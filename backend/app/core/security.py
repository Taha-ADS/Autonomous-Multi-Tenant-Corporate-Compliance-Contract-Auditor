from fastapi import Header, HTTPException, status

def get_tenant_id(x_tenant_id: str = Header(None)) -> str:
    """
    Dependency that extracts the active tenant ID from the X-Tenant-ID header.
    Enforces strict tenant isolation.
    """
    if not x_tenant_id or not x_tenant_id.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing or empty X-Tenant-ID header. Strict tenant isolation requires a valid Tenant ID."
        )
    
    tenant_id = x_tenant_id.strip()
    
    # Check for safe string format to avoid injection issues
    # Clean alphanumeric plus underscores/hyphens
    clean_tenant_id = "".join(c for c in tenant_id if c.isalnum() or c in ("-", "_"))
    if not clean_tenant_id or clean_tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid tenant ID format. Only alphanumeric characters, hyphens, and underscores are allowed."
        )
        
    return clean_tenant_id
