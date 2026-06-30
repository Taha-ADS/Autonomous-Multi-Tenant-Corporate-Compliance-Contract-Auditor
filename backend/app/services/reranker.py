from typing import List, Dict, Any, Tuple
from backend.app.services.llm_client import llm_client

class RerankerService:
    def __init__(self):
        self.cross_encoder = None
        self._initialized = False

    def _init_model(self):
        if self._initialized:
            return
        try:
            from sentence_transformers import CrossEncoder
            # Lazy load MiniLM cross-encoder (approx 80MB)
            self.cross_encoder = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")
            self._initialized = True
            print("Successfully loaded cross-encoder reranker model.")
        except Exception as e:
            print(f"Error loading cross-encoder model: {e}. Reranker will fall back to dynamic scoring.")
            self.cross_encoder = None
            self._initialized = True

    def rerank(self, tenant_id: str, query: str, chunks: List[Dict[str, Any]], top_k: int = 5) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """
        Re-ranks top chunks against the query using Cross-Encoder or fallback methods.
        Cuts context down to top_k (typically 5).
        """
        if not chunks:
            return [], {"reranked_results": []}
            
        self._init_model()
        trace = {"reranked_results": []}
        scored_chunks = []
        
        # Method 1: Local Cross-Encoder Reranking
        if self.cross_encoder:
            try:
                pairs = [[query, chunk["text"]] for chunk in chunks]
                scores = self.cross_encoder.predict(pairs)
                
                for idx, score in enumerate(scores):
                    scored_chunks.append((chunks[idx], float(score)))
                
                # Sort descending
                scored_chunks.sort(key=lambda x: x[1], reverse=True)
            except Exception as e:
                print(f"Cross-encoder execution error: {e}. Falling back.")
                scored_chunks = []
                
        # Method 2: LLM or Lexical overlap fallback
        if not scored_chunks:
            # Let's use a lexical/semantic overlap heuristic for zero-cost fallback
            # We calculate word intersection weights (jaccard-like, prioritizing headers and query terms)
            query_words = set(query.lower().split())
            for chunk in chunks:
                chunk_text_lower = chunk["text"].lower()
                
                # Boost if header matches query terms
                header_boost = 0.0
                header = chunk["metadata"].get("header", "")
                if header:
                    header_words = set(header.lower().split())
                    header_intersect = query_words.intersection(header_words)
                    header_boost = len(header_intersect) * 1.5
                    
                chunk_words = set(chunk_text_lower.split())
                intersect = query_words.intersection(chunk_words)
                
                # Calculate Jaccard similarity score
                union = query_words.union(chunk_words)
                jaccard = len(intersect) / len(union) if union else 0.0
                
                # Combine score
                score = jaccard + header_boost
                scored_chunks.append((chunk, score))
                
            scored_chunks.sort(key=lambda x: x[1], reverse=True)

        # Slice top_k
        reranked_results = []
        for rank, (chunk, score) in enumerate(scored_chunks[:top_k]):
            chunk_copy = dict(chunk)
            chunk_copy["rerank_score"] = score
            chunk_copy["rerank_rank"] = rank + 1
            reranked_results.append(chunk_copy)
            
            trace["reranked_results"].append({
                "id": chunk_copy["id"],
                "document_name": chunk_copy["metadata"].get("document_name", "unknown"),
                "header": chunk_copy["metadata"].get("header", "unknown"),
                "score": score
            })
            
        return reranked_results, trace

reranker = RerankerService()
