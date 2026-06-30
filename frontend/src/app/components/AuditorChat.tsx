"use client";

import React, { useState, useEffect, useRef } from "react";
import styles from "./AuditorChat.module.css";

interface Tenant {
  id: string;
  name: string;
}

interface Citation {
  id: string;
  document_name: string;
  header: string;
  child_text: string;
  parent_text: string;
  is_web: boolean;
  url: string;
}

interface RRFTraceItem {
  id: string;
  text: string;
  document_name: string;
  score: number;
}

interface RerankTraceItem {
  id: string;
  document_name: string;
  header: string;
  score: number;
}

interface Trace {
  query: string;
  sub_queries: string[];
  aggregated_chunks_count: number;
  evaluation: {
    is_sufficient: boolean;
    missing_info: string;
  };
  fallback_triggered: boolean;
  fallback_results_count: number;
  hallucination_check: {
    is_hallucinating: boolean;
    unsupported_claims: string[];
  };
  regeneration_attempts: number;
  retrieval_steps: {
    sub_query: string;
    hybrid_trace: {
      dense_results: RRFTraceItem[];
      sparse_results: RRFTraceItem[];
      rrf_results: RRFTraceItem[];
    };
    rerank_trace: {
      reranked_results: RerankTraceItem[];
    };
  }[];
}

interface Message {
  id: string;
  sender: "user" | "assistant";
  text: string;
  citations?: Citation[];
  trace?: Trace;
  is_sufficient?: boolean;
  is_hallucinating?: boolean;
}

interface AuditorChatProps {
  tenant: Tenant;
}

export default function AuditorChat({ tenant }: AuditorChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [selectedCitation, setSelectedCitation] = useState<Citation | null>(null);
  const [isMockMode, setIsMockMode] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Check health and if provider is Mock (meaning API keys are missing)
  const checkHealth = async () => {
    try {
      const response = await fetch("/api/health");
      if (response.ok) {
        const data = await response.json();
        setIsMockMode(data.provider === "mock");
      }
    } catch (e) {
      console.error("Error checking backend health:", e);
      setIsMockMode(true);
    }
  };

  useEffect(() => {
    checkHealth();
    // Pre-populate chat with welcoming message
    setMessages([
      {
        id: "welcome",
        sender: "assistant",
        text: `### Autonomous Compliance Auditor Ready\nWelcome to the compliance auditing portal for **${tenant.name}**. You can submit specific legal inquiries, ask regulatory questions, or run automated audits against the uploaded NDAs, policy documents, and contracts.\n\n*All vectorized data is strictly isolated within the tenant namespace: \`${tenant.id}\`.*`,
      },
    ]);
  }, [tenant.id]);

  useEffect(() => {
    // Scroll chat to bottom
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isGenerating]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isGenerating) return;

    const userMessage: Message = {
      id: `msg_${Date.now()}_user`,
      sender: "user",
      text: input,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsGenerating(true);

    try {
      const response = await fetch("/api/audit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Tenant-ID": tenant.id,
        },
        body: JSON.stringify({ query: userMessage.text }),
      });

      if (response.ok) {
        const data = await response.json();
        const assistantMessage: Message = {
          id: `msg_${Date.now()}_assistant`,
          sender: "assistant",
          text: data.result.answer,
          citations: data.result.citations,
          trace: data.trace,
          is_sufficient: data.result.is_sufficient,
          is_hallucinating: data.result.is_hallucinating,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        let errMessage = "Internal Server Error";
        try {
          const errText = await response.text();
          try {
            const errJson = JSON.parse(errText);
            errMessage = errJson.detail || errText;
          } catch {
            errMessage = errText || "Internal Server Error";
          }
        } catch (e) {
          console.error("Error reading response error text:", e);
        }

        // Custom explanation for transient gateway/proxy/rate-limit issues
        if (errMessage.includes("Internal Server Error") || response.status === 500 || response.status === 502 || response.status === 504) {
          errMessage = (
            "The audit pipeline returned a server connectivity error. This usually indicates that:\n" +
            "1. **FastAPI server is starting up or reloading** (which occurs after saving new API keys).\n" +
            "2. **Gemini API rate limits / quota exceeded** (if on a free tier and making multiple sequential requests).\n" +
            "3. **Local server is offline or reloading**.\n\n" +
            "**Recommendation:** Wait 5-10 seconds for the worker processes to finish booting, double-check your Gemini API Key in the Settings Panel, and retry your audit question!"
          );
        }

        const errorMessage: Message = {
          id: `msg_${Date.now()}_error`,
          sender: "assistant",
          text: `**Audit Pipeline Error:**\n\n${errMessage}`,
        };
        setMessages((prev) => [...prev, errorMessage]);
      }
    } catch (e) {
      console.error(e);
      const errorMessage: Message = {
        id: `msg_${Date.now()}_error`,
        sender: "assistant",
        text: "**Error:** A network error occurred while connecting to the auditing server.",
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsGenerating(false);
    }
  };

  // Simple clean parser to format LLM text (headers, lists, bolding, markdown tables)
  const formatMessageText = (text: string) => {
    if (!text) return "";
    
    // Convert headers: ### Header
    let formatted = text;
    
    // Split into paragraphs/blocks and map
    const blocks = formatted.split("\n\n");
    return blocks.map((block, idx) => {
      const trimmedBlock = block.trim();
      
      // Markdown Table Parser
      if (trimmedBlock.startsWith("|") && trimmedBlock.includes("-|")) {
        const lines = trimmedBlock.split("\n");
        const rows = lines.map(l => l.split("|").map(c => c.trim()).filter((c, i, a) => i > 0 && i < a.length - 1));
        
        // Remove separator row (the row containing ---)
        const headerRow = rows[0];
        const dataRows = rows.slice(2).filter(r => r.length > 0);
        
        return (
          <div key={idx} style={{ overflowX: "auto", margin: "14px 0" }}>
            <table className={styles.rrfTable}>
              <thead>
                <tr>
                  {headerRow.map((cell, cIdx) => (
                    <th key={cIdx}>{cell}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      // Headers
      if (trimmedBlock.startsWith("### ")) {
        return <h3 key={idx} style={{ marginTop: "14px", marginBottom: "8px", fontWeight: "600", fontSize: "1.1rem" }}>{trimmedBlock.replace("### ", "")}</h3>;
      }
      if (trimmedBlock.startsWith("**") && trimmedBlock.endsWith("**") && trimmedBlock.length < 50) {
        return <h4 key={idx} style={{ marginTop: "10px", marginBottom: "6px", fontWeight: "600", color: "#fff" }}>{trimmedBlock.replace(/\*\*/g, "")}</h4>;
      }

      // Lists
      if (trimmedBlock.startsWith("1. ") || trimmedBlock.startsWith("- ")) {
        const listItems = trimmedBlock.split("\n");
        const isOrdered = listItems[0].startsWith("1. ");
        
        const renderedItems = listItems.map((item, itemIdx) => {
          let itemText = isOrdered ? item.replace(/^[0-9]+\.\s+/, "") : item.replace(/^-\s+/, "");
          // Replace inline bolding: **text** -> <strong>text</strong>
          const boldRegex = /\*\*(.*?)\*\*/g;
          const matchParts = [];
          let lastIndex = 0;
          let match;
          
          while ((match = boldRegex.exec(itemText)) !== null) {
            if (match.index > lastIndex) {
              matchParts.push(itemText.substring(lastIndex, match.index));
            }
            matchParts.push(<strong key={match.index}>{match[1]}</strong>);
            lastIndex = boldRegex.lastIndex;
          }
          
          if (lastIndex < itemText.length) {
            matchParts.push(itemText.substring(lastIndex));
          }
          
          return <li key={itemIdx}>{matchParts.length > 0 ? matchParts : itemText}</li>;
        });

        return isOrdered ? (
          <ol key={idx} style={{ marginLeft: "20px", marginBottom: "10px" }}>{renderedItems}</ol>
        ) : (
          <ul key={idx} style={{ marginLeft: "20px", marginBottom: "10px" }}>{renderedItems}</ul>
        );
      }

      // Default paragraph formatting inline bolding
      const boldRegex = /\*\*(.*?)\*\*/g;
      const matchParts = [];
      let lastIndex = 0;
      let match;
      
      while ((match = boldRegex.exec(trimmedBlock)) !== null) {
        if (match.index > lastIndex) {
          matchParts.push(trimmedBlock.substring(lastIndex, match.index));
        }
        matchParts.push(<strong key={match.index}>{match[1]}</strong>);
        lastIndex = boldRegex.lastIndex;
      }
      
      if (lastIndex < trimmedBlock.length) {
        matchParts.push(trimmedBlock.substring(lastIndex));
      }

      return (
        <p key={idx} style={{ marginBottom: "12px", fontSize: "0.95rem", color: "var(--text-primary)" }}>
          {matchParts.length > 0 ? matchParts : trimmedBlock}
        </p>
      );
    });
  };

  const toggleTrace = (msgId: string) => {
    if (expandedTraceId === msgId) {
      setExpandedTraceId(null);
    } else {
      setExpandedTraceId(msgId);
      setActiveTab("overview");
    }
  };

  return (
    <div className={styles.container}>
      {/* Messages viewport */}
      <div className={styles.chatLog}>
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`${styles.messageRow} ${msg.sender === "user" ? styles.userRow : styles.assistantRow}`}
          >
            <div className={`${styles.bubble} ${msg.sender === "user" ? styles.userBubble : styles.assistantBubble}`}>
              {formatMessageText(msg.text)}
              
              {/* Citation Badges */}
              {msg.sender === "assistant" && msg.citations && msg.citations.length > 0 && (
                <div className={styles.citationsContainer}>
                  {msg.citations.map((cite, cIdx) => (
                    <span
                      key={cite.id}
                      className={`${styles.citationBadge} ${cite.is_web ? styles.webBadge : ""}`}
                      onClick={() => setSelectedCitation(cite)}
                      title={cite.is_web ? "Click to view fallback web url" : "Click to view parent vs child RAG context"}
                    >
                      {cite.is_web ? (
                        <>
                          {/* Globe SVG */}
                          <svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" strokeWidth="2" fill="none">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="2" y1="12" x2="22" y2="12" />
                            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                          </svg>
                          Web: {cite.document_name.substring(0, 20)}...
                        </>
                      ) : (
                        <>
                          {/* File Text SVG */}
                          <svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" strokeWidth="2" fill="none">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                            <line x1="16" y1="13" x2="8" y2="13" />
                            <line x1="16" y1="17" x2="8" y2="17" />
                          </svg>
                          {cite.document_name.substring(0, 15)}.. | {cite.header.substring(0, 15)}..
                        </>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Trace Toggle Button */}
            {msg.sender === "assistant" && msg.trace && (
              <div>
                <button className={styles.traceToggleBtn} onClick={() => toggleTrace(msg.id)}>
                  {/* Activity SVG Icon */}
                  <svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" strokeWidth="2" fill="none">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                  {expandedTraceId === msg.id ? "Hide RAG Pipeline Trace" : "View RAG Pipeline Trace"}
                </button>
              </div>
            )}

            {/* Expandable Trace Drawer */}
            {msg.sender === "assistant" && msg.trace && expandedTraceId === msg.id && (
              <div className={`${styles.traceBox} glass-panel`}>
                <div className={styles.traceHeader}>
                  <div className={styles.traceTitle}>
                    <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2.5" fill="none" className="spinner">
                      <line x1="12" y1="2" x2="12" y2="6" />
                      <line x1="12" y1="18" x2="12" y2="22" />
                      <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
                      <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
                      <line x1="2" y1="12" x2="6" y2="12" />
                      <line x1="18" y1="12" x2="22" y2="12" />
                      <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
                      <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
                    </svg>
                    Audit Execution Details
                  </div>
                  <span className="tag tag-info" style={{ fontSize: "0.65rem" }}>
                    Tenant Isolated Log
                  </span>
                </div>

                <div className={styles.tabs}>
                  <button className={`${styles.tab} ${activeTab === "overview" ? styles.activeTab : ""}`} onClick={() => setActiveTab("overview")}>
                    Pipeline States
                  </button>
                  <button className={`${styles.tab} ${activeTab === "hybrid" ? styles.activeTab : ""}`} onClick={() => setActiveTab("hybrid")}>
                    Sparse-Dense & RRF
                  </button>
                  <button className={`${styles.tab} ${activeTab === "rerank" ? styles.activeTab : ""}`} onClick={() => setActiveTab("rerank")}>
                    Reranker
                  </button>
                </div>

                <div className={styles.tabContent}>
                  {activeTab === "overview" && (
                    <div>
                      <div className={styles.traceSubHeader}>Decomposed Search Queries:</div>
                      <ul className={styles.decomposedList}>
                        {msg.trace.sub_queries.map((sq, sIdx) => (
                          <li key={sIdx} className={styles.decomposedItem}>
                            <svg viewBox="0 0 24 24" width="10" height="10" stroke="var(--accent-primary)" strokeWidth="3" fill="none">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            {sq}
                          </li>
                        ))}
                      </ul>

                      <div className={styles.traceSubHeader}>Evaluator Steps & Guardrails:</div>
                      <div className={styles.guardrailGrid}>
                        <div className={styles.guardrailCard}>
                          <div className={styles.guardrailCardTitle}>RAG Retrieval Evaluation</div>
                          {msg.trace.evaluation.is_sufficient ? (
                            <span className="tag tag-success">Sufficient Evidence</span>
                          ) : (
                            <div>
                              <span className="tag tag-warning">Insufficient Evidence</span>
                              <div style={{ fontSize: "0.7rem", marginTop: "6px", color: "var(--text-muted)" }}>
                                Missing: {msg.trace.evaluation.missing_info}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className={styles.guardrailCard}>
                          <div className={styles.guardrailCardTitle}>DuckDuckGo Web Fallback</div>
                          {msg.trace.fallback_triggered ? (
                            <div>
                              <span className="tag tag-warning">Triggered Fallback</span>
                              <div style={{ fontSize: "0.7rem", marginTop: "6px", color: "var(--text-muted)" }}>
                                Fetched {msg.trace.fallback_results_count} web regulations
                              </div>
                            </div>
                          ) : (
                            <span className="tag tag-success">Local Chunks Sufficient</span>
                          )}
                        </div>

                        <div className={styles.guardrailCard}>
                          <div className={styles.guardrailCardTitle}>Hallucination Grader</div>
                          {msg.trace.hallucination_check.is_hallucinating ? (
                            <div>
                              <span className="tag tag-danger">Hallucination Detected</span>
                              <div style={{ fontSize: "0.7rem", marginTop: "6px", color: "var(--text-muted)" }}>
                                Unsupported: {msg.trace.hallucination_check.unsupported_claims.join(", ")}
                              </div>
                            </div>
                          ) : (
                            <span className="tag tag-success">No Hallucinations Detected</span>
                          )}
                        </div>

                        <div className={styles.guardrailCard}>
                          <div className={styles.guardrailCardTitle}>Regeneration Correction Loop</div>
                          <div style={{ fontWeight: "600", color: "white" }}>
                            {msg.trace.regeneration_attempts} corrections executed
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "hybrid" && (
                    <div>
                      {msg.trace.retrieval_steps.map((step, sIdx) => (
                        <div key={sIdx} style={{ marginBottom: "16px" }}>
                          <div style={{ fontSize: "0.75rem", fontFamily: "var(--font-mono)", color: "white", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "4px" }}>
                            Sub-Query {sIdx + 1}: "{step.sub_query}"
                          </div>
                          
                          <div className={styles.traceSubHeader}>Reciprocal Rank Fusion Ranks (Dense vs Sparse vs RRF):</div>
                          <table className={styles.rrfTable}>
                            <thead>
                              <tr>
                                <th>Doc Source</th>
                                <th>Text Preview</th>
                                <th>RRF Combined Score</th>
                              </tr>
                            </thead>
                            <tbody>
                              {step.hybrid_trace.rrf_results.slice(0, 5).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  <td>{row.document_name}</td>
                                  <td style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>{row.text}</td>
                                  <td style={{ fontFamily: "var(--font-mono)", color: "var(--accent-primary)" }}>{row.score.toFixed(5)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeTab === "rerank" && (
                    <div>
                      {msg.trace.retrieval_steps.map((step, sIdx) => (
                        <div key={sIdx} style={{ marginBottom: "16px" }}>
                          <div style={{ fontSize: "0.75rem", fontFamily: "var(--font-mono)", color: "white", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "4px" }}>
                            Sub-Query {sIdx + 1}: "{step.sub_query}"
                          </div>
                          
                          <div className={styles.traceSubHeader}>SentenceTransformer Cross-Encoder Relevance Scores (Top 5):</div>
                          <table className={styles.rrfTable}>
                            <thead>
                              <tr>
                                <th>Doc</th>
                                <th>Header</th>
                                <th>Cross-Encoder score</th>
                              </tr>
                            </thead>
                            <tbody>
                              {step.rerank_trace.reranked_results.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  <td>{row.document_name}</td>
                                  <td>{row.header}</td>
                                  <td style={{ fontFamily: "var(--font-mono)", color: row.score > 0 ? "var(--color-success)" : "var(--color-danger)" }}>
                                    {row.score.toFixed(4)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Loading Spinner during Generation */}
        {isGenerating && (
          <div className={`${styles.messageRow} ${styles.assistantRow}`}>
            <div className={`${styles.bubble} ${styles.assistantBubble}`} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="var(--accent-primary)" strokeWidth="3" fill="none" className="spinner">
                <line x1="12" y1="2" x2="12" y2="6" />
                <line x1="12" y1="18" x2="12" y2="22" />
                <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
                <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
                <line x1="2" y1="12" x2="6" y2="12" />
                <line x1="18" y1="12" x2="22" y2="12" />
                <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
                <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
              </svg>
              <span>Compliance auditor is executing RAG retrieval & Self-correction evaluations...</span>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Warning for Mock Demo mode */}
      {isMockMode && (
        <div className={styles.warningNote}>
          {/* Info SVG */}
          <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2.5" fill="none">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>
            <strong>Demo Mock Engine Active:</strong> No API keys are configured. The auditor is returning simulated audit results. Configure API keys in the Settings Panel to enable full Gemini integrations.
          </span>
        </div>
      )}

      {/* Input Form */}
      <form onSubmit={handleSubmit} className={styles.inputForm}>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Ask a compliance query (e.g. 'Identify liability limits and GDPR compliance in recent contracts')"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isGenerating}
        />
        <button type="submit" className="btn-primary" disabled={isGenerating || !input.trim()}>
          {/* Send SVG */}
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
          Audit
        </button>
      </form>

      {/* Parent-Child Context Modal Overlay */}
      {selectedCitation && (
        <div className={styles.modalOverlay} onClick={() => setSelectedCitation(null)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitle}>
                Hierarchical Source Context Context: <strong>{selectedCitation.document_name}</strong>
              </div>
              <button className={styles.modalCloseBtn} onClick={() => setSelectedCitation(null)}>
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className={styles.modalBody}>
              {selectedCitation.is_web ? (
                <div className={styles.blockContainer}>
                  <div className={styles.blockTitle}>External Fallback Web Snippet</div>
                  <div style={{ marginBottom: "12px", color: "var(--text-muted)", fontSize: "0.8rem" }}>
                    URL: <a href={selectedCitation.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-primary)", textDecoration: "underline" }}>{selectedCitation.url}</a>
                  </div>
                  <div className={styles.blockText}>{selectedCitation.child_text}</div>
                </div>
              ) : (
                <>
                  <div className={`${styles.blockContainer} ${styles.childHighlight}`}>
                    <div className={styles.blockTitle}>Child Chunk Matched (Granular Vector Matching)</div>
                    <div className={styles.blockText}>
                      <strong>Clause: {selectedCitation.header}</strong>
                      <p style={{ marginTop: "8px", fontStyle: "italic", color: "var(--text-secondary)" }}>
                        {selectedCitation.child_text}
                      </p>
                    </div>
                  </div>

                  <div className={styles.blockContainer}>
                    <div className={styles.blockTitle}>Parent Chunk Context (Fed to LLM Generator)</div>
                    <div className={`${styles.blockText} ${styles.parentTextHighlight}`}>
                      {selectedCitation.parent_text}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
