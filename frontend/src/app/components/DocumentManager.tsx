"use client";

import React, { useState, useEffect, useRef } from "react";
import styles from "./DocumentManager.module.css";

interface Tenant {
  id: string;
  name: string;
  description: string;
}

interface DocumentInfo {
  filename: string;
}

interface DocumentManagerProps {
  tenant: Tenant;
  onDocumentsChange?: () => void;
}

export default function DocumentManager({ tenant, onDocumentsChange }: DocumentManagerProps) {
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch documents whenever the tenant changes
  const fetchDocuments = async () => {
    try {
      const response = await fetch("/api/documents", {
        headers: {
          "X-Tenant-ID": tenant.id,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setDocuments(data);
        if (onDocumentsChange) {
          onDocumentsChange();
        }
      } else {
        console.error("Failed to load documents");
      }
    } catch (e) {
      console.error("Error fetching documents:", e);
    }
  };

  useEffect(() => {
    fetchDocuments();
    setErrorMsg("");
  }, [tenant.id]);

  const triggerFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await uploadFile(files[0]);
    }
  };

  const uploadFile = async (file: File) => {
    if (!file.name.endsWith(".pdf")) {
      setErrorMsg("Only PDF files are supported.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);
    setUploadStatus("Uploading file to secure server...");
    setErrorMsg("");

    const formData = new FormData();
    formData.append("file", file);

    // Run a fake visual progress loop for indexing stages
    const progressInterval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev < 40) {
          setUploadStatus("Deconstructing PDF layout structure...");
          return prev + 10;
        } else if (prev < 70) {
          setUploadStatus("Segmenting clauses & building parent-child hierarchy...");
          return prev + 8;
        } else if (prev < 90) {
          setUploadStatus("Generating semantic embeddings & extracting markdown tables...");
          return prev + 5;
        }
        return prev;
      });
    }, 800);

    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        headers: {
          "X-Tenant-ID": tenant.id,
        },
        body: formData,
      });

      clearInterval(progressInterval);

      if (response.ok) {
        setUploadProgress(100);
        setUploadStatus("Compliance vector indexing complete!");
        setTimeout(() => {
          setIsUploading(false);
          setUploadProgress(0);
          fetchDocuments();
        }, 1200);
      } else {
        const errorData = await response.json();
        setErrorMsg(errorData.detail || "Upload and indexing failed.");
        setIsUploading(false);
      }
    } catch (e) {
      clearInterval(progressInterval);
      setErrorMsg("Network error occurred during document ingestion.");
      setIsUploading(false);
      console.error(e);
    }
  };

  const handleDelete = async (filename: string) => {
    if (!confirm(`Are you sure you want to delete "${filename}"? This will clear all its semantic chunks from the vector index.`)) {
      return;
    }

    try {
      const response = await fetch(`/api/documents/${filename}`, {
        method: "DELETE",
        headers: {
          "X-Tenant-ID": tenant.id,
        },
      });

      if (response.ok) {
        fetchDocuments();
      } else {
        alert("Failed to delete document.");
      }
    } catch (e) {
      console.error("Delete error:", e);
      alert("Error deleting document.");
    }
  };

  return (
    <div className={styles.container}>
      {/* Upload Box */}
      <div className={styles.dropzone} onClick={triggerFileInput}>
        <input
          type="file"
          accept=".pdf"
          ref={fileInputRef}
          className={styles.hiddenInput}
          onChange={handleFileChange}
          disabled={isUploading}
        />
        
        {/* Upload SVG Icon */}
        <svg className={styles.uploadIcon} viewBox="0 0 24 24" width="36" height="36" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        
        <p className={styles.uploadTitle}>Ingest Regulatory PDF</p>
        <p className={styles.uploadSub}>Parent-child hierarchical parsing</p>
      </div>

      {/* Uploading Status Progress bar */}
      {isUploading && (
        <div className={styles.progressBarContainer}>
          <div className={styles.progressInfo}>
            <span>{uploadStatus}</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className={styles.progressBar}>
            <div className={styles.progressFill} style={{ width: `${uploadProgress}%` }}></div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="tag tag-danger" style={{ display: "block", textTransform: "none", padding: "10px 15px" }}>
          {errorMsg}
        </div>
      )}

      {/* Document Inventory */}
      <h4 className={styles.sectionHeader}>Isolated Vault Files</h4>
      
      <div className={styles.documentList}>
        {documents.length > 0 ? (
          documents.map((doc, idx) => (
            <div key={idx} className={styles.documentItem}>
              <div className={styles.docInfo}>
                {/* PDF SVG Icon */}
                <svg className={styles.docIcon} viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                  <polyline points="10 9 9 9 8 9" />
                </svg>
                <span className={styles.docName} title={doc.filename}>{doc.filename}</span>
              </div>
              <button 
                className={styles.deleteBtn}
                onClick={() => handleDelete(doc.filename)}
                title="Delete from index"
              >
                {/* Trash SVG Icon */}
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <line x1="10" y1="11" x2="10" y2="17" />
                  <line x1="14" y1="11" x2="14" y2="17" />
                </svg>
              </button>
            </div>
          ))
        ) : (
          <div className={styles.emptyState}>
            {/* Box Open SVG Icon */}
            <svg className={styles.emptyIcon} viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="12" x2="2" y2="12" />
              <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
              <polyline points="14 16 12 18 10 16" />
            </svg>
            <p>No documents uploaded in this secure workspace.</p>
          </div>
        )}
      </div>
    </div>
  );
}
