import re
from typing import List, Dict, Any, Tuple
from rank_bm25 import BM25Okapi
from backend.app.services.vector_db import vector_db
from backend.app.services.llm_client import llm_client

def tokenize(text: str) -> List[str]:
    """
    Cleans and tokenizes text into lowercase words.
    """
    return re.findall(r'\w+', text.lower())

class HybridSearchService:
    @staticmethod
    def search(tenant_id: str, query: str, top_k: int = 25) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """
        Executes sparse-dense hybrid search and combines ranks via Reciprocal Rank Fusion (RRF).
        
        Returns:
            fused_results: list of chunks ordered by RRF score.
            trace: dictionary containing pipeline execution details for UI visualization.
        """
        trace = {
            "query": query,
            "dense_results": [],
            "sparse_results": [],
            "rrf_results": []
        }
        
        # 1. Generate query embedding
        query_embeddings = llm_client.embed_texts([query])
        query_embedding = query_embeddings[0] if query_embeddings else []
        
        if not query_embedding:
            return [], trace

        # 2. Get top 25 dense results
        dense_hits = vector_db.query_chunks(tenant_id, query_embedding, top_k=25)
        trace["dense_results"] = [
            {
                "id": hit["id"],
                "text": hit["text"][:150] + "...",
                "document_name": hit["metadata"].get("document_name", "unknown"),
                "score": float(1.0 - hit["distance"])
            }
            for hit in dense_hits
        ]

        # 3. Get top 25 sparse results via BM25
        # Fetch all chunks for this tenant to build BM25 corpus dynamically
        all_chunks = []
        if vector_db.get_active_db() == "chroma":
            if not vector_db.chroma_collection:
                vector_db._init_chroma()
            data = vector_db.chroma_collection.get(
                where={"tenant_id": tenant_id},
                include=["documents", "metadatas"]
            )
            if data and data["ids"]:
                for i in range(len(data["ids"])):
                    all_chunks.append({
                        "id": data["ids"][i],
                        "text": data["documents"][i],
                        "metadata": data["metadatas"][i]
                    })
        else:
            # Pinecone dynamic BM25 fallback:
            # Since Pinecone doesn't support easy full scan without vector matching,
            # we query Pinecone with a broad search or query dense hits as the corpus.
            # However, for hybrid BM25 to work properly in Pinecone, we query Chroma-backed uploads.
            # Because we save copy of uploads locally, we can fall back to reading the local text files
            # or use Chroma collection as local index. Let's query Chroma (if configured or available).
            # To ensure it always works, we fall back to Chroma for local indexing.
            if vector_db.chroma_client:
                data = vector_db.chroma_collection.get(
                    where={"tenant_id": tenant_id},
                    include=["documents", "metadatas"]
                )
                if data and data["ids"]:
                    for i in range(len(data["ids"])):
                        all_chunks.append({
                            "id": data["ids"][i],
                            "text": data["documents"][i],
                            "metadata": data["metadatas"][i]
                        })

        sparse_hits = []
        if all_chunks:
            # Build BM25
            tokenized_corpus = [tokenize(chunk["text"]) for chunk in all_chunks]
            bm25 = BM25Okapi(tokenized_corpus)
            
            # Score
            query_tokens = tokenize(query)
            scores = bm25.get_scores(query_tokens)
            
            # Zip and Sort
            chunk_scores = list(zip(all_chunks, scores))
            chunk_scores.sort(key=lambda x: x[1], reverse=True)
            
            # Select top 25
            top_sparse = chunk_scores[:25]
            for rank, (chunk, score) in enumerate(top_sparse):
                if score > 0:  # only include actual keyword matches
                    sparse_hits.append({
                        "id": chunk["id"],
                        "text": chunk["text"],
                        "metadata": chunk["metadata"],
                        "score": float(score)
                    })
            
            trace["sparse_results"] = [
                {
                    "id": hit["id"],
                    "text": hit["text"][:150] + "...",
                    "document_name": hit["metadata"].get("document_name", "unknown"),
                    "score": hit["score"]
                }
                for hit in sparse_hits
            ]

        # 4. Reciprocal Rank Fusion (RRF)
        # Create score lookups
        dense_ranks = {hit["id"]: idx + 1 for idx, hit in enumerate(dense_hits)}
        sparse_ranks = {hit["id"]: idx + 1 for idx, hit in enumerate(sparse_hits)}
        
        # Combine all unique IDs
        all_ids = set(dense_ranks.keys()).union(set(sparse_ranks.keys()))
        
        # Map IDs back to full chunk dictionary
        id_to_chunk = {}
        for hit in dense_hits:
            id_to_chunk[hit["id"]] = hit
        for hit in sparse_hits:
            id_to_chunk[hit["id"]] = hit
            
        rrf_scores = []
        for cid in all_ids:
            dense_rank = dense_ranks.get(cid, None)
            sparse_rank = sparse_ranks.get(cid, None)
            
            rrf_score = 0.0
            if dense_rank is not None:
                rrf_score += 1.0 / (60.0 + dense_rank)
            if sparse_rank is not None:
                rrf_score += 1.0 / (60.0 + sparse_rank)
                
            rrf_scores.append((cid, rrf_score))
            
        # Sort by RRF score descending
        rrf_scores.sort(key=lambda x: x[1], reverse=True)
        
        # Build list of final chunks
        fused_results = []
        for rank, (cid, score) in enumerate(rrf_scores[:top_k]):
            chunk = id_to_chunk[cid]
            fused_results.append({
                "id": cid,
                "text": chunk["text"],
                "metadata": chunk["metadata"],
                "rrf_score": score,
                "rank": rank + 1
            })
            
        trace["rrf_results"] = [
            {
                "id": hit["id"],
                "text": hit["text"][:150] + "...",
                "document_name": hit["metadata"].get("document_name", "unknown"),
                "score": hit["rrf_score"]
            }
            for hit in fused_results
        ]
        
        return fused_results, trace

hybrid_search = HybridSearchService()
