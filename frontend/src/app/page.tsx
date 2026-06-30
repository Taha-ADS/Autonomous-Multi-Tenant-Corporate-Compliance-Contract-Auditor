"use client";

import React, { useState, useEffect } from "react";
import styles from "./page.module.css";
import DocumentManager from "./components/DocumentManager";
import AuditorChat from "./components/AuditorChat";
import ProjectInfo from "./components/ProjectInfo";

interface Tenant {
  id: string;
  name: string;
  description: string;
}

export default function Home() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [activeTenant, setActiveTenant] = useState<Tenant | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [activeView, setActiveView] = useState<"about" | "console">("about");

  // Settings states
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [pineconeApiKey, setPineconeApiKey] = useState("");
  const [pineconeEnvironment, setPineconeEnvironment] = useState("");
  const [pineconeIndex, setPineconeIndex] = useState("");
  const [vectorDbType, setVectorDbType] = useState("chroma");
  const [primaryLlm, setPrimaryLlm] = useState("gemini");
  const [embeddingModel, setEmbeddingModel] = useState("local");
  const [geminiModelName, setGeminiModelName] = useState("gemini-2.5-flash");
  const [openaiModelName, setOpenaiModelName] = useState("gpt-4o-mini");

  // Advanced toggles for settings modal
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Masked states (returned from backend for input placeholders)
  const [masks, setMasks] = useState({
    gemini: "",
    openai: "",
    pinecone: ""
  });

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Fetch mock tenants list
  const fetchTenants = async () => {
    try {
      const response = await fetch("/api/tenants");
      if (response.ok) {
        const data = await response.json();
        setTenants(data);
        if (data.length > 0) {
          setActiveTenant(data[0]);
        }
      }
    } catch (e) {
      console.error("Error fetching tenants:", e);
    }
  };

  // Fetch settings info
  const fetchSettings = async () => {
    try {
      const response = await fetch("/api/settings");
      if (response.ok) {
        const data = await response.json();
        setVectorDbType(data.vector_db_type);
        setPrimaryLlm(data.primary_llm);
        setEmbeddingModel(data.embedding_model);
        setGeminiModelName(data.gemini_model_name);
        setOpenaiModelName(data.openai_model_name);
        setPineconeEnvironment(data.pinecone_environment || "");
        setPineconeIndex(data.pinecone_index || "");
        
        setMasks({
          gemini: data.gemini_api_key_masked,
          openai: data.openai_api_key_masked,
          pinecone: data.pinecone_api_key_masked
        });
      }
    } catch (e) {
      console.error("Error fetching settings:", e);
    }
  };

  useEffect(() => {
    fetchTenants();
    fetchSettings();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          gemini_api_key: geminiApiKey,
          openai_api_key: openaiApiKey,
          pinecone_api_key: pineconeApiKey,
          pinecone_environment: pineconeEnvironment,
          pinecone_index: pineconeIndex,
          vector_db_type: vectorDbType,
          primary_llm: primaryLlm,
          embedding_model: embeddingModel,
          gemini_model_name: geminiModelName,
          openai_model_name: openaiModelName,
        }),
      });

      if (response.ok) {
        setSaveSuccess(true);
        setGeminiApiKey("");
        setOpenaiApiKey("");
        setPineconeApiKey("");
        
        fetchSettings();
        
        setTimeout(() => {
          setSaveSuccess(false);
          setShowSettings(false);
        }, 1500);
      } else {
        alert("Failed to save settings.");
      }
    } catch (e) {
      console.error("Save settings error:", e);
      alert("Error saving settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTenantChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selected = tenants.find(t => t.id === e.target.value);
    if (selected) {
      setActiveTenant(selected);
    }
  };

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <main className={styles.dashboardLayout}>
      {/* 1. HEADER BAR: Title, Navigation, settings */}
      <header className={styles.header}>
        <div className={styles.logoArea} onClick={() => setActiveView("about")}>
          <svg className={styles.logoIcon} viewBox="0 0 24 24" width="26" height="26" stroke="currentColor" strokeWidth="2.5" fill="none">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <span className={styles.logoTitle}>Compliance & Contract Auditor</span>
        </div>

        <div className={styles.headerControls}>
          {/* Navigation Links */}
          <button 
            className={`${styles.navLink} ${activeView === "about" ? styles.activeNavLink : ""}`}
            onClick={() => setActiveView("about")}
          >
            Overview & Architecture
          </button>
          
          <button 
            className={`${styles.navLink} ${activeView === "console" ? styles.activeNavLink : ""}`}
            onClick={() => setActiveView("console")}
          >
            Workspace Console
          </button>

          {activeView === "console" && activeTenant && (
            <div className={styles.tenantDropdownContainer}>
              <span className={styles.dropdownLabel}>Client:</span>
              <select 
                className={styles.selectTenant} 
                value={activeTenant.id} 
                onChange={handleTenantChange}
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* System Settings configuration */}
          <button 
            className={styles.settingsBtn}
            onClick={() => setShowSettings(true)}
            title="Setup LLM API Keys"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {/* 2. MAIN BODY CONDITIONAL VIEW */}
      {activeView === "about" ? (
        /* A. LANDING MARKETING & ARCHITECTURE VIEW */
        <div className={styles.landingViewport}>
          <div className={styles.landingContainer}>
            {/* Hero Section */}
            <section className={styles.heroSection}>
              <h1 className={styles.heroTitle}>
                Autonomous Corporate Compliance & Contract Auditor
              </h1>
              <p className={styles.heroSubtitle}>
                A layout-aware, Multi-Tenant RAG audit pipeline powered by Google Gemini and local semantic vector models to deconstruct contracts and verify regulatory alignments.
              </p>
              <div className={styles.heroButtons}>
                <button 
                  className={styles.btnPrimaryLarge}
                  onClick={() => setActiveView("console")}
                >
                  Launch Audit Console
                  <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </button>
                <button 
                  className={styles.btnSecondaryLarge}
                  onClick={() => scrollToSection("architecture")}
                >
                  Explore RAG Architecture
                </button>
              </div>
            </section>

            {/* Core Features Grid */}
            <section>
              <h2 className={styles.sectionTitle}>Engine Capabilities</h2>
              <p className={styles.sectionSubtitle}>Designed to overcome standard RAG failures on complex formatting and strict security rules.</p>
              
              <div className={styles.featureGrid}>
                <div className={styles.featureCard}>
                  <div className={styles.featureIconBox}>
                    <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill="none">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <line x1="9" y1="3" x2="9" y2="21" />
                      <line x1="15" y1="3" x2="15" y2="21" />
                      <line x1="3" y1="9" x2="21" y2="9" />
                      <line x1="3" y1="15" x2="21" y2="15" />
                    </svg>
                  </div>
                  <h3 className={styles.featureTitle}>Layout-Aware Parser</h3>
                  <p className={styles.featureDesc}>
                    Uses font size thresholds and vertical boundaries to extract headers (Parent Chunks) and sub-clauses (Child Chunks), preserving tables in Markdown syntax.
                  </p>
                </div>

                <div className={styles.featureCard}>
                  <div className={styles.featureIconBox}>
                    <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill="none">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </div>
                  <h3 className={styles.featureTitle}>Dense-Sparse Fusion</h3>
                  <p className={styles.featureDesc}>
                    Blends semantic vector matches with exact BM25 keyword matching via Reciprocal Rank Fusion (RRF) to easily retrieve specific clauses like "Section 10(b)".
                  </p>
                </div>

                <div className={styles.featureCard}>
                  <div className={styles.featureIconBox}>
                    <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill="none">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                  </div>
                  <h3 className={styles.featureTitle}>Strict Multi-Tenancy</h3>
                  <p className={styles.featureDesc}>
                    Dynamic vector-level client isolation. Queries filter metadata tags (<code style={{ color: "var(--accent-primary)" }}>{"tenant_id"}</code>) to prevent document leakage across corporate vaults.
                  </p>
                </div>

                <div className={styles.featureCard}>
                  <div className={styles.featureIconBox}>
                    <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill="none">
                      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                    </svg>
                  </div>
                  <h3 className={styles.featureTitle}>Self-Correcting Loops</h3>
                  <p className={styles.featureDesc}>
                    Self-RAG guardrails check document sufficiency, grading and correcting hallucinated drafts prior to response delivery.
                  </p>
                </div>
              </div>
            </section>

            {/* Pipeline Visualizer (Timeline) */}
            <section id="architecture" className={styles.archSection}>
              <h2 className={styles.sectionTitle}>The Agentic RAG Execution Pipeline</h2>
              <p className={styles.sectionSubtitle}>How the auditor processes, validates, and refines a compliance audit query step-by-step.</p>

              <div className={styles.timeline}>
                <div className={styles.timelineItem}>
                  <div className={styles.timelineNode}>1</div>
                  <div className={styles.timelineCard}>
                    <div className={styles.timelineHeader}>
                      <span className={styles.timelineTitle}>Query Decomposition</span>
                      <span className={`${styles.timelineTag} ${styles.tagLlm}`}>Gemini LLM</span>
                    </div>
                    <p className={styles.timelineDesc}>
                      Breaks down complex compliance prompts (e.g. comparing termination rules and GDPR liabilities) into 1 to 3 distinct atomic questions.
                    </p>
                  </div>
                </div>

                <div className={styles.timelineItem}>
                  <div className={styles.timelineNode}>2</div>
                  <div className={styles.timelineCard}>
                    <div className={styles.timelineHeader}>
                      <span className={styles.timelineTitle}>Isolated Hybrid Retrieval</span>
                      <span className={`${styles.timelineTag} ${styles.tagDb}`}>Chroma DB</span>
                    </div>
                    <p className={styles.timelineDesc}>
                      Performs concurrent dense (cosine vector) and sparse (BM25) lookups on the active tenant's document chunks, combining scores with Reciprocal Rank Fusion (RRF).
                    </p>
                  </div>
                </div>

                <div className={styles.timelineItem}>
                  <div className={styles.timelineNode}>3</div>
                  <div className={styles.timelineCard}>
                    <div className={styles.timelineHeader}>
                      <span className={styles.timelineTitle}>Semantic Re-ranking</span>
                      <span className={`${styles.timelineTag} ${styles.tagEmbed}`}>MiniLM Cross-Encoder</span>
                    </div>
                    <p className={styles.timelineDesc}>
                      Evaluates retrieved contexts with a SentenceTransformer reranker, filtering out irrelevant chunks to present only critical clauses.
                    </p>
                  </div>
                </div>

                <div className={styles.timelineItem}>
                  <div className={styles.timelineNode}>4</div>
                  <div className={styles.timelineCard}>
                    <div className={styles.timelineHeader}>
                      <span className={styles.timelineTitle}>Context Sufficiency & Fallbacks</span>
                      <span className={`${styles.timelineTag} ${styles.tagLlm}`}>Self-RAG Evaluator</span>
                    </div>
                    <p className={styles.timelineDesc}>
                      Inspects matches. If internal files lack context, triggers a fallback web search (Wikipedia/DuckDuckGo) for external rules, keeping local client data isolated.
                    </p>
                  </div>
                </div>

                <div className={styles.timelineItem}>
                  <div className={styles.timelineNode}>5</div>
                  <div className={styles.timelineCard}>
                    <div className={styles.timelineHeader}>
                      <span className={styles.timelineTitle}>Factual Grader & Regeneration</span>
                      <span className={`${styles.timelineTag} ${styles.tagLlm}`}>Hallucination Grader</span>
                    </div>
                    <p className={styles.timelineDesc}>
                      Grades draft answers against source files. If unsupported assertions are detected, regenerates with correction prompts, ensuring 100% grounded facts.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* B. ACTIVE AUDIT CONSOLE VIEW */
        <section className={styles.mainGrid}>
          <div className={styles.leftPanel}>
            {activeTenant && (
              <>
                <DocumentManager tenant={activeTenant} />
                <ProjectInfo />
              </>
            )}
          </div>

          <div className={styles.rightPanel}>
            {activeTenant && (
              <AuditorChat tenant={activeTenant} />
            )}
          </div>
        </section>
      )}

      {/* 3. SETTINGS MODAL DIALOG OVERLAY */}
      {showSettings && (
        <div className={styles.modalOverlay} onClick={() => setShowSettings(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}>System Settings & Credentials</h3>
              <button className={styles.modalCloseBtn} onClick={() => setShowSettings(false)}>
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2.5" fill="none">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className={styles.modalBody}>
              <form onSubmit={handleSaveSettings} className={styles.formGrid}>
                {/* Gemini Setup (Primary) */}
                <div className={styles.formGroup}>
                  <label className={styles.label}>Google Gemini API Key</label>
                  <input
                    type="password"
                    className={styles.input}
                    placeholder={masks.gemini ? `Configured: ${masks.gemini}` : "Enter Gemini API Key"}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                  />
                  <span className={styles.inputHelp}>
                    Provide your Gemini API key from Google AI Studio. This is used for generation, RAG evaluation, and grading.
                  </span>
                </div>

                {/* Local Embeddings / Chroma default confirmation */}
                <div style={{ padding: "12px", background: "rgba(255,255,255,0.02)", border: "1px solid var(--border-color)", borderRadius: "6px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  <strong>🔒 Zero-Config Local Storage:</strong> All documents and clauses are vectorized and stored <strong>locally in Chroma DB</strong>. There is no need for external cloud keys or subscriptions to run multi-tenant compliance testing.
                </div>

                {/* Advanced Orchestration Settings Toggle */}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ alignSelf: "flex-start", padding: "6px 12px", fontSize: "0.75rem" }}
                  onClick={() => setShowAdvanced(!showAdvanced)}
                >
                  {showAdvanced ? "Hide Advanced Settings" : "Show Advanced Options (OpenAI / Pinecone)"}
                </button>

                {showAdvanced && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px", padding: "16px", background: "rgba(0,0,0,0.15)", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.03)" }}>
                    <div className={styles.formGroup}>
                      <label className={styles.label}>Vector DB Provider</label>
                      <select className={styles.select} value={vectorDbType} onChange={(e) => setVectorDbType(e.target.value)}>
                        <option value="chroma">Chroma DB (Local SQLite)</option>
                        <option value="pinecone">Pinecone Cloud (Enterprise Segment)</option>
                      </select>
                    </div>

                    {vectorDbType === "pinecone" && (
                      <>
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Pinecone API Key</label>
                          <input
                            type="password"
                            className={styles.input}
                            placeholder={masks.pinecone ? `Configured: ${masks.pinecone}` : "Enter Pinecone API Key"}
                            value={pineconeApiKey}
                            onChange={(e) => setPineconeApiKey(e.target.value)}
                          />
                        </div>
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Pinecone Environment</label>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder="e.g. us-east-1"
                            value={pineconeEnvironment}
                            onChange={(e) => setPineconeEnvironment(e.target.value)}
                          />
                        </div>
                        <div className={styles.formGroup}>
                          <label className={styles.label}>Pinecone Index Name</label>
                          <input
                            type="text"
                            className={styles.input}
                            value={pineconeIndex}
                            onChange={(e) => setPineconeIndex(e.target.value)}
                          />
                        </div>
                      </>
                    )}

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Primary LLM Engine</label>
                      <select className={styles.select} value={primaryLlm} onChange={(e) => setPrimaryLlm(e.target.value)}>
                        <option value="gemini">Gemini API (Google GenAI)</option>
                        <option value="openai">OpenAI API (GPT)</option>
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>OpenAI API Key</label>
                      <input
                        type="password"
                        className={styles.input}
                        placeholder={masks.openai ? `Configured: ${masks.openai}` : "Enter OpenAI API Key"}
                        value={openaiApiKey}
                        onChange={(e) => setOpenaiApiKey(e.target.value)}
                      />
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Embedding Engine</label>
                      <select className={styles.select} value={embeddingModel} onChange={(e) => setEmbeddingModel(e.target.value)}>
                        <option value="local">Local (all-MiniLM-L6-v2) [Zero-Config]</option>
                        <option value="gemini">Gemini Embeddings (text-embedding-004)</option>
                        <option value="openai">OpenAI Embeddings (text-embedding-3-small)</option>
                      </select>
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>Gemini Model Name</label>
                      <input type="text" className={styles.input} value={geminiModelName} onChange={(e) => setGeminiModelName(e.target.value)} />
                    </div>

                    <div className={styles.formGroup}>
                      <label className={styles.label}>OpenAI Model Name</label>
                      <input type="text" className={styles.input} value={openaiModelName} onChange={(e) => setOpenaiModelName(e.target.value)} />
                    </div>
                  </div>
                )}

                <div className={styles.actionsBar}>
                  {saveSuccess && (
                    <span className={styles.saveSuccess}>
                      <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="3" fill="none">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Config saved successfully.
                    </span>
                  )}
                  <button type="button" className="btn-secondary" onClick={() => setShowSettings(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Settings"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
