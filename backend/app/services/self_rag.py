from typing import List, Dict, Any, Tuple
from pydantic import BaseModel, Field
from backend.app.services.hybrid_search import hybrid_search
from backend.app.services.reranker import reranker
from backend.app.services.web_search import web_search
from backend.app.services.llm_client import llm_client

# Pydantic Schemas for Structured LLM Outputs
class QueryDecomposition(BaseModel):
    sub_queries: List[str] = Field(description="List of 1 to 3 distinct atomic questions derived from the parent query.")

class RetrievalEvaluation(BaseModel):
    is_sufficient: bool = Field(description="True if the retrieved contexts have enough information to answer the query, False otherwise.")
    missing_info: str = Field(description="Details on what crucial information is missing from the retrieved contexts.")

class HallucinationCheck(BaseModel):
    is_hallucinating: bool = Field(description="True if the response contains claims not supported by the context.")
    unsupported_claims: List[str] = Field(description="List of specific sentences or claims in the response that are unsupported.")

class SelfRAGService:
    @staticmethod
    def audit_query(tenant_id: str, query: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """
        Executes the full agentic Self-RAG loop.
        
        Returns:
            result: Response data including the audited answer and evaluation scores.
            trace: Visual tracking data containing step-by-step logs for the frontend.
        """
        trace = {
            "query": query,
            "sub_queries": [],
            "retrieval_steps": [],
            "aggregated_chunks_count": 0,
            "evaluation": {},
            "fallback_triggered": False,
            "fallback_results_count": 0,
            "hallucination_check": {},
            "regeneration_attempts": 0
        }
        
        # 1. Query Decomposition
        decomp_prompt = f"Decompose this complex corporate compliance query into 1 to 3 simple, atomic search questions:\nQuery: {query}"
        decomp_system = "You are a legal compliance parser. Break down broad auditor questions into specific, searchable clauses."
        
        try:
            decomp_res = llm_client.generate_json(
                prompt=decomp_prompt,
                response_schema=QueryDecomposition,
                system_instruction=decomp_system
            )
            sub_queries = decomp_res.sub_queries if decomp_res.sub_queries else [query]
        except Exception as e:
            print(f"Decomposition error: {e}. Falling back to single query.")
            sub_queries = [query]
            
        trace["sub_queries"] = sub_queries
        
        # 2. Retrieve & Re-rank for each sub-query
        all_retrieved_chunks = {}
        
        for sub_q in sub_queries:
            # Hybrid search (top 25)
            hybrid_results, h_trace = hybrid_search.search(tenant_id, sub_q, top_k=25)
            # Re-rank (top 5)
            reranked_results, r_trace = reranker.rerank(tenant_id, sub_q, hybrid_results, top_k=5)
            
            trace["retrieval_steps"].append({
                "sub_query": sub_q,
                "hybrid_trace": h_trace,
                "rerank_trace": r_trace
            })
            
            # Aggregate unique chunks by ID
            for chunk in reranked_results:
                all_retrieved_chunks[chunk["id"]] = chunk
                
        # Keep top 5 aggregated chunks overall based on re-rank score or hybrid score
        final_chunks = list(all_retrieved_chunks.values())
        # Sort by rerank score (descending)
        if final_chunks and "rerank_score" in final_chunks[0]:
            final_chunks.sort(key=lambda x: x.get("rerank_score", 0.0), reverse=True)
        final_chunks = final_chunks[:5]
        trace["aggregated_chunks_count"] = len(final_chunks)
        
        # 3. Evaluator Step
        is_sufficient = True
        missing_info = ""
        
        if not final_chunks:
            is_sufficient = False
            missing_info = "No matching documents found in vector database."
        else:
            context_str = "\n\n".join([f"[Source: {c['metadata'].get('document_name')}]\n{c['text']}" for c in final_chunks])
            eval_prompt = f"Query: {query}\n\nRetrieved Contexts:\n{context_str}\n\nEvaluate if these contexts contain enough info to answer the query."
            eval_system = "You are a strict compliance auditor validator. Assess if the context contains direct evidence to answer the query."
            
            try:
                eval_res = llm_client.generate_json(
                    prompt=eval_prompt,
                    response_schema=RetrievalEvaluation,
                    system_instruction=eval_system
                )
                is_sufficient = eval_res.is_sufficient
                missing_info = eval_res.missing_info
            except Exception as e:
                print(f"Evaluator error: {e}. Defaulting to sufficient.")
                is_sufficient = True
                
        trace["evaluation"] = {
            "is_sufficient": is_sufficient,
            "missing_info": missing_info
        }
        
        # 4. Fallback Step (Web Search)
        web_contexts = []
        if not is_sufficient:
            trace["fallback_triggered"] = True
            # Search web using the original query
            web_hits = web_search.search(query, max_results=3)
            trace["fallback_results_count"] = len(web_hits)
            
            for idx, hit in enumerate(web_hits):
                web_contexts.append({
                    "id": f"web_{idx}",
                    "text": f"Source: {hit['title']} ({hit['url']})\n{hit['text']}",
                    "metadata": {
                        "document_name": hit["title"],
                        "url": hit["url"],
                        "header": "Web Search Fallback",
                        "tenant_id": tenant_id
                    }
                })
                
        # Merge contexts (prefer PDF chunks, append web if fallback triggered)
        active_chunks = final_chunks.copy()
        if web_contexts:
            active_chunks.extend(web_contexts)
            
        # 5. Generator Step (with Hallucination correction loop)
        context_str = "\n\n".join([f"[Document: {c['metadata'].get('document_name')} | Header: {c['metadata'].get('header')}]\n{c['text']}" for c in active_chunks])
        
        system_prompt = (
            "You are an expert multi-tenant Corporate Compliance & Contract Auditor. Your answers must be "
            "strictly factual, professional, and directly grounded in the provided contexts. If the context does not "
            "contain the answer, state that clearly. NEVER formulate claims outside the provided contexts."
        )
        
        gen_prompt = f"Query: {query}\n\nContexts:\n{context_str}\n\nDraft a comprehensive compliance audit response."
        
        response_draft = llm_client.generate(prompt=gen_prompt, system_instruction=system_prompt, temperature=0.0)
        
        # 6. Hallucination Grader Loop
        grader_system = "You are a factual checking system. Verify if the generated response is 100% grounded in the contexts."
        attempts = 0
        max_attempts = 2
        is_hallucinating = False
        unsupported_claims = []
        
        # Run loop only if we have contexts (avoid loop on empty context fallback messages)
        if active_chunks:
            while attempts < max_attempts:
                grader_prompt = f"Contexts:\n{context_str}\n\nDraft Answer:\n{response_draft}\n\nVerify if this answer introduces external facts."
                
                try:
                    grade_res = llm_client.generate_json(
                        prompt=grader_prompt,
                        response_schema=HallucinationCheck,
                        system_instruction=grader_system
                    )
                    is_hallucinating = grade_res.is_hallucinating
                    unsupported_claims = grade_res.unsupported_claims
                except Exception as e:
                    print(f"Hallucination grading error: {e}. Bypassing correction.")
                    is_hallucinating = False
                    unsupported_claims = []
                    
                if not is_hallucinating:
                    break
                    
                # If hallucinating, regenerate
                attempts += 1
                trace["regeneration_attempts"] = attempts
                print(f"Hallucination detected on attempt {attempts}: {unsupported_claims}. Regenerating...")
                
                correction_prompt = (
                    f"Query: {query}\n\nContexts:\n{context_str}\n\n"
                    f"Your previous draft introduced unsupported claims: {unsupported_claims}.\n"
                    f"Please rewrite the answer. Focus strictly on the contexts. Do NOT include those unsupported claims."
                )
                response_draft = llm_client.generate(prompt=correction_prompt, system_instruction=system_prompt, temperature=0.0)
                
        trace["hallucination_check"] = {
            "is_hallucinating": is_hallucinating,
            "unsupported_claims": unsupported_claims
        }
        
        # Prepare parent node reference context previews for the UI
        # This shows the user parent text context when they click on child citations
        citations = []
        for chunk in active_chunks:
            citations.append({
                "id": chunk["id"],
                "document_name": chunk["metadata"].get("document_name", "unknown"),
                "header": chunk["metadata"].get("header", "unknown"),
                "child_text": chunk["text"],
                "parent_text": chunk["metadata"].get("parent_text", chunk["text"]),
                "is_web": chunk["id"].startswith("web_"),
                "url": chunk["metadata"].get("url", "")
            })
            
        result = {
            "query": query,
            "answer": response_draft,
            "is_sufficient": is_sufficient,
            "is_hallucinating": is_hallucinating,
            "unsupported_claims": unsupported_claims,
            "citations": citations
        }
        
        return result, trace

self_rag = SelfRAGService()
