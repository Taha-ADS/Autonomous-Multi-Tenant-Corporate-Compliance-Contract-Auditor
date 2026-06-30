# 🏢 Autonomous Multi-Tenant Corporate Compliance & Contract Auditor

An enterprise-grade, agentic RAG application designed to parse, index, and audit complex corporate contracts, financial regulations, and internal HR policies. Built with layout-aware chunking, hybrid search (Sparse-Dense fusion), semantic re-ranking, and strict multi-tenant isolation.

---

## 🏗️ Core Architecture Overview

```mermaid
graph TD
    A[Contract PDF Ingestion] --> B[pdfplumber Font/Layout Parser]
    B --> C[Parent-Child Document Chunking]
    C --> D[Embeddings Generator]
    D --> E[(Isolated Vector Store)]
    
    subgraph "Strict Multi-Tenancy Segregation"
        E -->|Tenant A Metadata Filter| F[Acme Corporation Vault]
        E -->|Tenant B Metadata Filter| G[Stark Industries Vault]
    end
    
    H[Auditor Compliance Query] --> I[Gemini Query Decomposition]
    I --> J[Sparse-Dense Hybrid Retrieval & RRF]
    J --> K[Cross-Encoder Reranker]
    K --> L{Self-RAG Evaluator}
    
    L -->|Context Insufficient| M[Web Search Fallback]
    L -->|Context Sufficient| N[Gemini Draft Generation]
    
    M --> N
    N --> O{Hallucination Grader}
    O -->|Fail| P[Regeneration Correction Loop]
    P --> N
    O -->|Pass| Q[Grounded Compliance Answer + Citation badges]
```

---

## 🌟 Advanced Features

1. **Strict Multi-Tenancy Isolation**: Implements vector-level security boundaries. In Chroma DB, tenant isolation is enforced dynamically via metadata queries (`where={"tenant_id": tenant_id}`), ensuring a client vault never leaks data to another tenant context.
2. **Layout-Aware Hierarchical Chunking**: Unlike naive text-splitters that fragment tables and paragraphs, this parser extracts document headers (Parent Chunks) and sub-clauses (Child Chunks). Sub-queries match granular Child nodes, while the LLM receives the broader Parent context window to preserve definitions and clauses.
3. **Sparse-Dense Hybrid Retrieval**: Fuses semantic vector lookups (Dense Cosine Similarity) with lexical token matches (Sparse BM25 Okapi) to locate alphanumeric headers like *"Section 409A"* or *"Exhibit C"*. Ranks are merged using **Reciprocal Rank Fusion (RRF)**.
4. **SentenceTransformer Re-ranking**: Integrates a local `ms-marco-MiniLM-L-6-v2` Cross-Encoder to evaluate the semantic relevance of retrieve contexts, purging irrelevant blocks before generating responses.
5. **Self-RAG Guardrails & Auto-Correction**: 
   * **Retrieval Evaluator**: Inspects context sufficiency and triggers public web searches if internal documents lack compliance facts.
   * **Hallucination Grader**: Intercepts draft responses, checks them against original text chunks, and executes auto-regeneration loops if unsupported claims are found.
6. **Visual Pipeline Trace Dashboard**: Exposes the full agentic process—displaying decomposed queries, RRF score matrices, re-ranking relevance, and grading metrics.

---

## 🛠️ Technology Stack

*   **Frontend**: Next.js 16 (Turbopack, React 19, TypeScript)
*   **Styling**: Vanilla CSS (sleek dark mode, glassmorphism, responsive split views)
*   **Backend**: FastAPI, Uvicorn, Python 3.11
*   **Vector Database**: Chroma DB (Local Persistent SQL Store) or Pinecone (Cloud Enterprise)
*   **AI Engines**: Google Gemini API (Primary), OpenAI (Advanced Option), SentenceTransformers (Local embeddings and Cross-Encoder re-rankers)

---

## 🚀 Quick Start Guide

### Prerequisites
*   **Python**: Version 3.10 or 3.11 installed.
*   **Node.js**: Version 18.0 or newer.
*   **API Key**: A **Google Gemini API Key** (from [Google AI Studio](https://aistudio.google.com/)).

### Step 1: Clone and Set Up Backend
1. Open your terminal in the `backend/` directory:
   ```bash
   pip install -r requirements.txt
   ```
2. Start the FastAPI development server:
   ```bash
   python run.py
   ```
   The backend will initialize local embedding weights and bind to `http://127.0.0.1:8000`.

### Step 2: Set Up Frontend
1. Open a new terminal in the `frontend/` directory and install packages:
   ```bash
   npm install
   ```
2. Launch the dev server:
   ```bash
   npm run dev
   ```
   Next.js Turbopack will compile and run on **[http://localhost:3000](http://localhost:3000)**.

---

## 📝 End-to-End Walkthrough & Ingestion Testing

1.  **Configure API Keys**: Open [http://localhost:3000](http://localhost:3000), click the **Gear Icon** in the top-right header navbar, paste your **Gemini API Key**, and click **Save**.
2.  **Upload a NDA/Contract**: Select **Acme Corporation** from the *Client Vault* dropdown. Drag and drop any regulatory or agreement PDF (like an NDA). Watch the progress bar index layout hierarchies.
3.  **Run an Audit Query**: Submit a query in the chat console (e.g., *"What is the notice period for contract termination?"*).
4.  **Inspect Parent-Child Chunks**: Click on the **Citation Badges** at the bottom of the auditor's response to view the granular matched sub-clause vs. the complete parent section fed to Gemini.
5.  **Review the Visual Trace**: Click **View RAG Pipeline Trace** to inspect the RRF tables, Cross-Encoder scores, and hallucination evaluations.
6.  **Test Tenant Isolation**: Swap the Client dropdown to **Stark Industries**. Notice the file list is empty. Submit the same query. The evaluator will flag the local database context as insufficient and trigger a secure DuckDuckGo/Wikipedia fallback search instead of leaking Acme's data!
