import os
import json
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data"
SETTINGS_FILE = DATA_DIR / "settings.json"

DATA_DIR.mkdir(exist_ok=True)

class AppSettings(BaseModel):
    # API Keys
    gemini_api_key: str = ""
    openai_api_key: str = ""
    pinecone_api_key: str = ""
    pinecone_environment: str = ""
    pinecone_index: str = ""
    
    # Provider choices
    vector_db_type: str = "chroma"  # "chroma" or "pinecone"
    primary_llm: str = "gemini"     # "gemini" or "openai" or "mock"
    embedding_model: str = "gemini"  # "gemini", "openai", or "local" (sentence-transformers)
    
    # Model Names
    gemini_model_name: str = "gemini-2.5-flash" # Default to 2.5 flash
    openai_model_name: str = "gpt-4o-mini"
    
    # App Settings
    chunk_size: int = 1000
    chunk_overlap: int = 200

def load_settings() -> AppSettings:
    # 1. Start with defaults or environment variables
    settings_dict = {
        "gemini_api_key": os.getenv("GEMINI_API_KEY", ""),
        "openai_api_key": os.getenv("OPENAI_API_KEY", ""),
        "pinecone_api_key": os.getenv("PINECONE_API_KEY", ""),
        "pinecone_environment": os.getenv("PINECONE_ENVIRONMENT", ""),
        "pinecone_index": os.getenv("PINECONE_INDEX", ""),
        "vector_db_type": os.getenv("VECTOR_DB_TYPE", "chroma"),
        "primary_llm": os.getenv("PRIMARY_LLM", "gemini"),
        "embedding_model": os.getenv("EMBEDDING_MODEL", "local"), # default to local for zero-config embeddings
    }
    
    # 2. Override with settings.json if exists
    if SETTINGS_FILE.exists():
        try:
            with open(SETTINGS_FILE, "r") as f:
                saved = json.load(f)
                for k, v in saved.items():
                    if v is not None:
                        settings_dict[k] = v
        except Exception as e:
            print(f"Error loading settings file: {e}")
            
    # Clean up empty strings or whitespace
    for k in settings_dict:
        if isinstance(settings_dict[k], str):
            settings_dict[k] = settings_dict[k].strip()
            
    return AppSettings(**settings_dict)

def save_settings(settings: AppSettings):
    try:
        with open(SETTINGS_FILE, "w") as f:
            json.dump(settings.model_dump(), f, indent=4)
        # Also update os.environ for other services to see
        os.environ["GEMINI_API_KEY"] = settings.gemini_api_key
        os.environ["OPENAI_API_KEY"] = settings.openai_api_key
        os.environ["PINECONE_API_KEY"] = settings.pinecone_api_key
        os.environ["PINECONE_ENVIRONMENT"] = settings.pinecone_environment
        os.environ["PINECONE_INDEX"] = settings.pinecone_index
        os.environ["VECTOR_DB_TYPE"] = settings.vector_db_type
        os.environ["PRIMARY_LLM"] = settings.primary_llm
        os.environ["EMBEDDING_MODEL"] = settings.embedding_model
    except Exception as e:
        print(f"Error saving settings file: {e}")

# Global settings instance
settings = load_settings()
