import os
import shutil
from typing import List
from fastapi import FastAPI, UploadFile, File, Header, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.app.core.config import settings, save_settings, AppSettings, DATA_DIR
from backend.app.core.security import get_tenant_id
from backend.app.services.pdf_parser import PDFLayoutParser
from backend.app.services.vector_db import vector_db
from backend.app.services.llm_client import llm_client
from backend.app.services.self_rag import self_rag
from backend.app.services.reranker import reranker

app = FastAPI(
    title="Autonomous Multi-Tenant Corporate Compliance & Contract Auditor",
    version="1.0.0"
)

# Configure CORS for Next.js dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # allow all origins in prototyping/local execution
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Input Schemas
class AuditRequest(BaseModel):
    query: str

class SettingsUpdateRequest(BaseModel):
    gemini_api_key: str = ""
    openai_api_key: str = ""
    pinecone_api_key: str = ""
    pinecone_environment: str = ""
    pinecone_index: str = ""
    vector_db_type: str = "chroma"
    primary_llm: str = "gemini"
    embedding_model: str = "local"
    gemini_model_name: str = "gemini-2.5-flash"
    openai_model_name: str = "gpt-4o-mini"

# Endpoints
@app.get("/api/health")
def health_check():
    return {"status": "healthy", "provider": llm_client.get_active_provider(), "db": vector_db.get_active_db()}

@app.get("/api/tenants")
def list_tenants():
    # Return pre-populated mock tenants to demonstrate multi-tenancy instantly
    return [
        {"id": "tenant_acme", "name": "Acme Corporation", "description": "General contracts and corporate NDA audits."},
        {"id": "tenant_globex", "name": "Globex Logistics", "description": "Global freight logistics, tax, and regional GDPR policies."},
        {"id": "tenant_stark", "name": "Stark Industries", "description": "Advanced technology exports and NDA compliance."}
    ]

@app.post("/api/upload")
async def upload_document(
    file: UploadFile = File(...),
    tenant_id: str = Depends(get_tenant_id)
):
    """
    Saves document to tenant's directory, chunks it layout-aware,
    embeds child clauses, and indexes in vector database.
    """
    if not file.filename.endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF documents are supported."
        )

    # Clean filename
    filename = "".join(c for c in file.filename if c.isalnum() or c in (".", "-", "_"))
    
    # Strictly isolated local storage path
    tenant_dir = DATA_DIR / "uploads" / tenant_id
    tenant_dir.mkdir(parents=True, exist_ok=True)
    file_path = tenant_dir / filename

    try:
        # Write file
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        # Parse layout-aware
        parent_chunks, child_chunks = PDFLayoutParser.parse_pdf(str(file_path), tenant_id)
        
        if not child_chunks:
            # Clean up
            os.remove(file_path)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Could not extract any content chunks from the PDF file."
            )
            
        # Generate embeddings for child chunks
        texts = [chunk["text"] for chunk in child_chunks]
        embeddings = llm_client.embed_texts(texts)
        
        # Add to vector database
        vector_db.add_chunks(tenant_id, child_chunks, embeddings)
        
        return {
            "filename": filename,
            "parent_chunks_count": len(parent_chunks),
            "child_chunks_count": len(child_chunks),
            "status": "Indexed Successfully"
        }
    except Exception as e:
        if file_path.exists():
            os.remove(file_path)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred during indexing: {str(e)}"
        )

@app.post("/api/audit")
def audit_compliance(
    request: AuditRequest,
    tenant_id: str = Depends(get_tenant_id)
):
    """
    Performs an autonomous compliance audit for the query under strict tenant isolation.
    Runs query decomposition, hybrid search, reranking, and self-RAG verification.
    """
    try:
        result, trace = self_rag.audit_query(tenant_id, request.query)
        return {"result": result, "trace": trace}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Audit execution failed: {str(e)}"
        )

@app.get("/api/documents")
def list_documents(tenant_id: str = Depends(get_tenant_id)):
    """
    Lists all documents uploaded by the tenant.
    """
    try:
        docs = vector_db.list_documents(tenant_id)
        return [{"filename": doc} for doc in docs]
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e)
        )

@app.delete("/api/documents/{doc_name}")
def delete_document(
    doc_name: str,
    tenant_id: str = Depends(get_tenant_id)
):
    """
    Deletes the document and all associated vector index chunks.
    """
    try:
        vector_db.delete_document(tenant_id, doc_name)
        return {"status": f"Document '{doc_name}' deleted successfully."}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e)
        )

@app.get("/api/settings")
def get_current_settings():
    # Return masked settings for visual and credential safety
    def mask(val: str) -> str:
        if not val:
            return ""
        if len(val) <= 8:
            return "****"
        return f"{val[:4]}...{val[-4:]}"
        
    return {
        "gemini_api_key_masked": mask(settings.gemini_api_key),
        "openai_api_key_masked": mask(settings.openai_api_key),
        "pinecone_api_key_masked": mask(settings.pinecone_api_key),
        "pinecone_environment": settings.pinecone_environment,
        "pinecone_index": settings.pinecone_index,
        "vector_db_type": settings.vector_db_type,
        "primary_llm": settings.primary_llm,
        "embedding_model": settings.embedding_model,
        "gemini_model_name": settings.gemini_model_name,
        "openai_model_name": settings.openai_model_name
    }

@app.post("/api/settings")
def update_settings(req: SettingsUpdateRequest):
    global settings
    # Parse update
    updated = AppSettings(
        gemini_api_key=req.gemini_api_key or settings.gemini_api_key,
        openai_api_key=req.openai_api_key or settings.openai_api_key,
        pinecone_api_key=req.pinecone_api_key or settings.pinecone_api_key,
        pinecone_environment=req.pinecone_environment or settings.pinecone_environment,
        pinecone_index=req.pinecone_index or settings.pinecone_index,
        vector_db_type=req.vector_db_type,
        primary_llm=req.primary_llm,
        embedding_model=req.embedding_model,
        gemini_model_name=req.gemini_model_name,
        openai_model_name=req.openai_model_name
    )
    
    # Save & Propagate to global singleton
    save_settings(updated)
    
    # Reinitialize singletons dynamically to apply keys immediately without restart
    settings = updated
    llm_client._initialize_clients()
    vector_db._init_chroma()
    vector_db._init_pinecone()
    reranker._initialized = False # force reload next call
    
    return {"status": "Settings updated and services re-initialized successfully."}
