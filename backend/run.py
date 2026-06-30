import os
import sys

# Inject parent directory of backend into Python path
backend_parent = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.append(backend_parent)
os.environ["PYTHONPATH"] = backend_parent + os.pathsep + os.environ.get("PYTHONPATH", "")

import uvicorn

if __name__ == "__main__":
    print("Starting Autonomous Multi-Tenant Corporate Compliance & Contract Auditor Backend...")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)
