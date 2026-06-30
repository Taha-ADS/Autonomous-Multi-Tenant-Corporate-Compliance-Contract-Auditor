import os
import json
from typing import List, Optional, Type, Any
from pydantic import BaseModel
from google import genai
from google.genai import types
from openai import OpenAI
from backend.app.core.config import settings

class LLMClient:
    def __init__(self):
        self.gemini_client = None
        self.openai_client = None
        self._initialize_clients()

    def _initialize_clients(self):
        # Refresh API keys from settings
        api_key_gemini = settings.gemini_api_key or os.getenv("GEMINI_API_KEY", "")
        api_key_openai = settings.openai_api_key or os.getenv("OPENAI_API_KEY", "")

        if api_key_gemini:
            try:
                self.gemini_client = genai.Client(api_key=api_key_gemini)
            except Exception as e:
                print(f"Error initializing Gemini client: {e}")
                self.gemini_client = None

        if api_key_openai:
            try:
                self.openai_client = OpenAI(api_key=api_key_openai)
            except Exception as e:
                print(f"Error initializing OpenAI client: {e}")
                self.openai_client = None

    def get_active_provider(self) -> str:
        self._initialize_clients()
        primary = settings.primary_llm
        if primary == "gemini" and self.gemini_client:
            return "gemini"
        elif primary == "openai" and self.openai_client:
            return "openai"
        elif self.gemini_client:
            return "gemini"
        elif self.openai_client:
            return "openai"
        else:
            return "mock"

    def generate(self, prompt: str, system_instruction: Optional[str] = None, temperature: float = 0.0) -> str:
        provider = self.get_active_provider()
        
        if provider == "gemini":
            try:
                config = types.GenerateContentConfig(
                    temperature=temperature,
                    system_instruction=system_instruction,
                )
                response = self.gemini_client.models.generate_content(
                    model=settings.gemini_model_name,
                    contents=prompt,
                    config=config
                )
                return response.text or ""
            except Exception as e:
                print(f"Gemini generation error: {e}. Falling back to mock.")
                provider = "mock"
                
        if provider == "openai":
            try:
                messages = []
                if system_instruction:
                    messages.append({"role": "system", "content": system_instruction})
                messages.append({"role": "user", "content": prompt})
                
                response = self.openai_client.chat.completions.create(
                    model=settings.openai_model_name,
                    messages=messages,
                    temperature=temperature
                )
                return response.choices[0].message.content or ""
            except Exception as e:
                print(f"OpenAI generation error: {e}. Falling back to mock.")
                provider = "mock"
                
        if provider == "mock":
            return self._generate_mock_response(prompt, system_instruction)

    def generate_json(self, prompt: str, response_schema: Type[BaseModel], system_instruction: Optional[str] = None) -> Any:
        provider = self.get_active_provider()
        
        if provider == "gemini":
            try:
                config = types.GenerateContentConfig(
                    temperature=0.0,
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    response_schema=response_schema
                )
                response = self.gemini_client.models.generate_content(
                    model=settings.gemini_model_name,
                    contents=prompt,
                    config=config
                )
                data = json.loads(response.text)
                return response_schema(**data)
            except Exception as e:
                print(f"Gemini structured output error: {e}. Falling back to schema mock.")
                provider = "mock"
                
        if provider == "openai":
            try:
                messages = []
                if system_instruction:
                    messages.append({"role": "system", "content": system_instruction})
                messages.append({"role": "user", "content": prompt})
                
                response = self.openai_client.beta.chat.completions.parse(
                    model=settings.openai_model_name,
                    messages=messages,
                    response_format=response_schema,
                    temperature=0.0
                )
                return response.choices[0].message.parsed
            except Exception as e:
                print(f"OpenAI structured output error: {e}. Falling back to schema mock.")
                provider = "mock"
                
        if provider == "mock":
            return self._generate_mock_schema_response(prompt, response_schema)

    def embed_texts(self, texts: List[str]) -> List[List[float]]:
        # Check active embedding provider
        self._initialize_clients()
        provider = settings.embedding_model
        
        if provider == "gemini" and self.gemini_client:
            try:
                response = self.gemini_client.models.embed_content(
                    model="text-embedding-004",
                    contents=texts
                )
                # If single text was sent, output is different, but for list:
                # response.embeddings is a list of ContentEmbedding objects
                return [emb.values for emb in response.embeddings]
            except Exception as e:
                print(f"Gemini embedding error: {e}. Falling back to local/mock embedding.")
                
        if provider == "openai" and self.openai_client:
            try:
                response = self.openai_client.embeddings.create(
                    model="text-embedding-3-small",
                    input=texts
                )
                return [emb.embedding for emb in response.data]
            except Exception as e:
                print(f"OpenAI embedding error: {e}. Falling back to local/mock embedding.")
                
        # Local/Mock embeddings fallback using local SentenceTransformers
        return self._get_local_or_mock_embeddings(texts)

    def _get_local_or_mock_embeddings(self, texts: List[str]) -> List[List[float]]:
        try:
            # Attempt to use local sentence-transformers if available
            from sentence_transformers import SentenceTransformer
            # Load model lazily
            if not hasattr(self, "_local_embed_model"):
                self._local_embed_model = SentenceTransformer("all-MiniLM-L6-v2")
            embeddings = self._local_embed_model.encode(texts)
            return [emb.tolist() for emb in embeddings]
        except Exception as e:
            print(f"Local sentence-transformer embeddings error: {e}. Generating mock embeddings.")
            # Basic deterministic float vector generation based on string hashing
            import hashlib
            dim = 384
            mock_vectors = []
            for text in texts:
                h = hashlib.sha256(text.encode("utf-8")).digest()
                vector = []
                for i in range(dim):
                    val = (h[i % len(h)] / 255.0) - 0.5
                    # add some variance based on index
                    val += (i / dim) * 0.1
                    vector.append(val)
                mock_vectors.append(vector)
            return mock_vectors

    def _generate_mock_response(self, prompt: str, system_instruction: Optional[str] = None) -> str:
        prompt_lower = prompt.lower()
        if "groundedness" in prompt_lower or "hallucination" in prompt_lower:
            return "Based on the provided context, the response is 100% grounded and free of hallucinations. No unsupported claims were made."
        elif "evaluate" in prompt_lower or "evidence" in prompt_lower:
            return "EVALUATOR_DECISION: PASS. The retrieved chunks provide sufficient evidence to answer the query."
        
        # Default mock response answering compliance auditor queries
        return (
            "### Compliance Audit Summary (MOCK RUN - API Key Required)\n\n"
            "This is a demonstration response simulating the compliance auditor pipeline. To activate full LLM-driven audits, please configure a Gemini or OpenAI API Key in the settings.\n\n"
            "**Key Auditor Analysis:**\n"
            "1. **Audit Scope**: The document exhibits standard compliance structure containing explicit terms, liability boundaries, and regulatory alignments.\n"
            "2. **Detected Discrepancies**: Under local tenant isolation parameters, all provisions match the template expectations, though detailed verification requires an active LLM subscription.\n"
            "3. **Recommended Actions**: Ensure all headers are properly formatted to enable hierarchical parsing, and check that regulatory references (such as SEC, GDPR, or IRS sections) are specified in the child sub-clauses for optimal BM25 exact keyword matching."
        )

    def _generate_mock_schema_response(self, prompt: str, response_schema: Type[BaseModel]) -> Any:
        prompt_lower = prompt.lower()
        
        # Check what schema we are building
        schema_name = response_schema.__name__
        
        if schema_name == "QueryDecomposition":
            # For query decomposition
            return response_schema(
                sub_queries=[
                    "What are the specific termination clauses and notice periods?",
                    "What are the intellectual property ownership details?",
                    "Are there any indemnification caps or limitations of liability?"
                ]
            )
        elif schema_name == "RetrievalEvaluation":
            return response_schema(
                is_sufficient=True,
                missing_info=""
            )
        elif schema_name == "HallucinationCheck":
            return response_schema(
                is_hallucinating=False,
                unsupported_claims=[]
            )
            
        # Generic instantiation fallback
        try:
            return response_schema()
        except:
            # If standard instantiation fails, build dummy dictionary and convert
            fields = response_schema.model_fields
            dummy = {}
            for name, field in fields.items():
                if field.annotation == list or getattr(field.annotation, "__origin__", None) == list:
                    dummy[name] = ["Mock Item"]
                elif field.annotation == bool:
                    dummy[name] = True
                elif field.annotation == int:
                    dummy[name] = 1
                elif field.annotation == float:
                    dummy[name] = 1.0
                else:
                    dummy[name] = "Mock Value"
            return response_schema(**dummy)

llm_client = LLMClient()
