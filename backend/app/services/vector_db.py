import os
import shutil
from typing import List, Dict, Any, Optional
import chromadb
from chromadb.config import Settings as ChromaSettings
from pinecone import Pinecone as PineconeClient, ServerlessSpec
from backend.app.core.config import settings, DATA_DIR

CHROMA_PATH = DATA_DIR / "chroma_db"

class VectorDatabase:
    def __init__(self):
        self.chroma_client = None
        self.pinecone_client = None
        self._init_chroma()
        self._init_pinecone()

    def _init_chroma(self):
        try:
            self.chroma_client = chromadb.PersistentClient(
                path=str(CHROMA_PATH)
            )
            # Create or get collection
            self.chroma_collection = self.chroma_client.get_or_create_collection(
                name="compliance_chunks"
            )
        except Exception as e:
            print(f"Error initializing Chroma DB: {e}")
            self.chroma_client = None

    def _init_pinecone(self):
        api_key = settings.pinecone_api_key or os.getenv("PINECONE_API_KEY", "")
        if api_key and settings.vector_db_type == "pinecone":
            try:
                self.pinecone_client = PineconeClient(api_key=api_key)
                
                # Check/Create index
                index_name = settings.pinecone_index or "compliance-auditor"
                existing_indexes = [index.name for index in self.pinecone_client.list_indexes()]
                
                if index_name not in existing_indexes:
                    # Create index
                    self.pinecone_client.create_index(
                        name=index_name,
                        dimension=384,  # default local MiniLM dimension, or 1536 for openai, 768 for gemini
                        metric="cosine",
                        spec=ServerlessSpec(cloud="aws", region="us-east-1")
                    )
                self.pinecone_index = self.pinecone_client.Index(index_name)
            except Exception as e:
                print(f"Error initializing Pinecone: {e}. Falling back to Chroma DB.")
                self.pinecone_client = None

    def get_active_db(self) -> str:
        if settings.vector_db_type == "pinecone" and self.pinecone_client:
            return "pinecone"
        return "chroma"

    def add_chunks(self, tenant_id: str, child_chunks: List[Dict[str, Any]], embeddings: List[List[float]]) -> None:
        """
        Securely inserts embeddings and child chunk text into the vector store.
        Strict isolation:
        - Chroma: uses the 'tenant_id' metadata filter
        - Pinecone: uses the 'tenant_id' namespace
        """
        db_type = self.get_active_db()
        
        ids = [chunk["id"] for chunk in child_chunks]
        texts = [chunk["text"] for chunk in child_chunks]
        metadatas = [chunk["metadata"] for chunk in child_chunks]
        
        # Double check that tenant_id is set in metadata
        for meta in metadatas:
            meta["tenant_id"] = tenant_id
            
        if db_type == "chroma":
            if not self.chroma_collection:
                self._init_chroma()
            self.chroma_collection.add(
                ids=ids,
                embeddings=embeddings,
                documents=texts,
                metadatas=metadatas
            )
            print(f"[Chroma] Ingested {len(ids)} chunks for tenant {tenant_id}.")
            
        elif db_type == "pinecone":
            # Pinecone metadata must be flat and cannot contain huge parent text if it exceeds index limits,
            # but standard text sizes are fine. Let's send in format required.
            vectors = []
            for i in range(len(ids)):
                vectors.append((
                    ids[i],
                    embeddings[i],
                    metadatas[i] # text is in metadata because Pinecone retrieves metadata
                ))
            # Pinecone write is isolated via Namespace
            self.pinecone_index.upsert(vectors=vectors, namespace=tenant_id)
            print(f"[Pinecone] Ingested {len(ids)} chunks in namespace '{tenant_id}'.")

    def query_chunks(self, tenant_id: str, query_embedding: List[float], top_k: int = 25) -> List[Dict[str, Any]]:
        """
        Retrieves matching chunks strictly filtered by the active tenant ID.
        """
        db_type = self.get_active_db()
        results = []
        
        if db_type == "chroma":
            if not self.chroma_collection:
                self._init_chroma()
            
            # Query Chroma with metadata filter
            response = self.chroma_collection.query(
                query_embeddings=[query_embedding],
                n_results=top_k,
                where={"tenant_id": tenant_id}
            )
            
            if response and response["ids"] and response["ids"][0]:
                for i in range(len(response["ids"][0])):
                    results.append({
                        "id": response["ids"][0][i],
                        "text": response["documents"][0][i],
                        "metadata": response["metadatas"][0][i],
                        "distance": response["distances"][0][i] if "distances" in response and response["distances"] else 0.0
                    })
                    
        elif db_type == "pinecone":
            # Query Pinecone in Namespace
            response = self.pinecone_index.query(
                vector=query_embedding,
                top_k=top_k,
                include_metadata=True,
                namespace=tenant_id
            )
            
            if response and response["matches"]:
                for match in response["matches"]:
                    meta = match["metadata"]
                    # Parent text is saved in metadata
                    results.append({
                        "id": match["id"],
                        "text": meta.get("parent_text", ""), # return parent text or clause text
                        "metadata": meta,
                        "distance": 1.0 - match["score"]  # mock distance format
                    })
                    
        return results

    def list_documents(self, tenant_id: str) -> List[str]:
        """
        Lists unique document names uploaded under the specified tenant ID.
        """
        db_type = self.get_active_db()
        doc_names = set()
        
        if db_type == "chroma":
            if not self.chroma_collection:
                self._init_chroma()
            
            # Fetch all metadata matching tenant_id
            data = self.chroma_collection.get(
                where={"tenant_id": tenant_id},
                include=["metadatas"]
            )
            if data and data["metadatas"]:
                for meta in data["metadatas"]:
                    if "document_name" in meta:
                        doc_names.add(meta["document_name"])
                        
        elif db_type == "pinecone":
            # Note: Pinecone doesn't support easy metadata groupings natively without scanning.
            # For prototyping we can query a dummy vector or use a metadata scan if supported.
            # A simple query or tracking upload list works.
            # Let's list from local tracker metadata if available, or do a dummy scan.
            # We can use Chroma to list local files or list files stored in dynamic settings/configs.
            # As a fallback and clean solution, we can scan files in the tenant's upload directory.
            tenant_dir = DATA_DIR / "uploads" / tenant_id
            if tenant_dir.exists():
                return os.listdir(tenant_dir)
                
        return list(doc_names)

    def delete_document(self, tenant_id: str, doc_name: str) -> None:
        """
        Deletes all chunks belonging to a document under the specified tenant ID.
        """
        db_type = self.get_active_db()
        
        if db_type == "chroma":
            if not self.chroma_collection:
                self._init_chroma()
            self.chroma_collection.delete(
                where={"$and": [
                    {"tenant_id": {"$eq": tenant_id}},
                    {"document_name": {"$eq": doc_name}}
                ]}
            )
        elif db_type == "pinecone":
            # Pinecone deletion requires ID list or metadata filter (if supported on index)
            # Pinecone serverless supports filtering:
            try:
                self.pinecone_index.delete(
                    filter={"document_name": doc_name},
                    namespace=tenant_id
                )
            except Exception as e:
                print(f"Pinecone delete error: {e}")
                
        # Also clean up file from upload directory
        file_path = DATA_DIR / "uploads" / tenant_id / doc_name
        if file_path.exists():
            os.remove(file_path)

    def delete_tenant(self, tenant_id: str) -> None:
        """
        Completely clears data for a tenant (used for tenant offboarding).
        """
        db_type = self.get_active_db()
        
        if db_type == "chroma":
            if not self.chroma_collection:
                self._init_chroma()
            self.chroma_collection.delete(
                where={"tenant_id": tenant_id}
            )
        elif db_type == "pinecone":
            try:
                self.pinecone_index.delete(delete_all=True, namespace=tenant_id)
            except Exception as e:
                print(f"Pinecone namespace deletion error: {e}")
                
        # Clean local storage
        tenant_dir = DATA_DIR / "uploads" / tenant_id
        if tenant_dir.exists():
            shutil.rmtree(tenant_dir)

vector_db = VectorDatabase()
