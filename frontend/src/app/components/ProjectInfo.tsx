"use client";

import React, { useState } from "react";
import styles from "./ProjectInfo.module.css";

export default function ProjectInfo() {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className={styles.container}>
      <div className={styles.titleRow} onClick={() => setIsOpen(!isOpen)}>
        <h4 className={styles.title}>
          {/* Shield SVG Icon */}
          <svg viewBox="0 0 24 24" width="14" height="14" stroke="var(--accent-primary)" strokeWidth="2.5" fill="none">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          System Architecture
        </h4>
        <svg 
          className={`${styles.chevron} ${isOpen ? styles.chevronExpanded : ""}`} 
          viewBox="0 0 24 24" 
          width="16" 
          height="16" 
          stroke="currentColor" 
          strokeWidth="2.5" 
          fill="none"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>

      {isOpen && (
        <div className={styles.content}>
          <p className={styles.intro}>
            An enterprise-grade, agentic RAG contract auditing platform enforcing absolute data privacy and layout preservation.
          </p>

          <div>
            <h5 className={styles.sectionHeader}>Security Boundary</h5>
            <div className={styles.isolatedBadge}>Strict Tenant Isolation</div>
            <p style={{ marginTop: "6px", fontSize: "0.72rem", color: "var(--text-muted)", lineHeight: "1.35" }}>
              Vectors are segregated dynamically in Chroma using metadata query filters (<code style={{ color: "#fff" }}>tenant_id</code>) and stored in distinct namespace directories, ensuring client vaults never leak data.
            </p>
          </div>

          <div>
            <h5 className={styles.sectionHeader}>RAG Auditing Loop</h5>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
              <div className={styles.flowItem}>
                <span className={styles.flowTitle}>1. Layout-Aware Parser</span>
                <span className={styles.flowDesc}>Extracts fonts and layout metrics to build structural sections (Parent Chunks) while grouping small paragraphs/clauses into semantic tokens (Child Chunks).</span>
              </div>
              <div className={styles.flowItem}>
                <span className={styles.flowTitle}>2. Sparse-Dense Hybrid Match</span>
                <span className={styles.flowDesc}>Queries vectors using dense cosine similarities alongside sparse BM25 keyword matching, combined dynamically using Reciprocal Rank Fusion (RRF).</span>
              </div>
              <div className={styles.flowItem}>
                <span className={styles.flowTitle}>3. Semantic Reranking</span>
                <span className={styles.flowDesc}>Passes combined matches to a SentenceTransformer Cross-Encoder to rank clauses by relevance context, discarding non-essential elements.</span>
              </div>
              <div className={styles.flowItem}>
                <span className={styles.flowTitle}>4. Self-RAG Guardrails</span>
                <span className={styles.flowDesc}>Evaluates context sufficiency. Verifies that Gemini does not introduce external facts (Hallucination Grader), executing auto-correction loops.</span>
              </div>
              <div className={styles.flowItem}>
                <span className={styles.flowTitle}>5. Web Search Fallback</span>
                <span className={styles.flowDesc}>If internal resources lack context, the agent searches Wikipedia/DuckDuckGo for general policies, preventing failure without leaking local data.</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
