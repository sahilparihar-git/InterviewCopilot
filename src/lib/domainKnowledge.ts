// Preloaded Domain Knowledge Base & Technical Vocabulary for Internship & Entry-Level Job Interviews
// Domains: Cybersecurity (Primary), Artificial Intelligence, Full Stack Development

export type InterviewDomain = "cybersecurity" | "ai" | "fullstack";

export interface PreloadedQA {
  keywords: RegExp;
  bullets: string[];
}

export const DOMAIN_VOCABULARY: Record<InterviewDomain, string[]> = {
  cybersecurity: [
    "Cybersecurity", "SOC Analyst", "Penetration Testing", "Ethical Hacking", "SIEM", "Splunk", "Wireshark",
    "Nmap", "Metasploit", "Burp Suite", "OWASP Top 10", "SQL Injection", "SQLi", "Cross-Site Scripting", "XSS",
    "CSRF", "Cross-Site Request Forgery", "Zero Trust", "Firewall", "IDS", "IPS", "Cryptography", "AES", "RSA",
    "Hashing", "SHA-256", "MD5", "Public Key Infrastructure", "PKI", "SSL", "TLS", "HTTPS", "IAM", "Multi-Factor Authentication",
    "MFA", "OAuth2", "SAML", "Vulnerability Management", "CVE", "CVSS", "Incident Response", "DFIR", "Phishing",
    "Malware", "Ransomware", "Trojan", "Rootkit", "EDR", "Endpoint Detection", "Buffer Overflow", "Port Scanning",
    "TCP/IP", "DNS Spoofing", "Man-in-the-Middle", "MitM", "DDoS", "Denial of Service", "CISSP", "CEH", "Security+"
  ],
  ai: [
    "Artificial Intelligence", "Machine Learning", "Deep Learning", "Supervised Learning", "Unsupervised Learning",
    "Reinforcement Learning", "Neural Network", "CNN", "RNN", "LSTM", "Transformer", "LLM", "Large Language Model",
    "RAG", "Retrieval Augmented Generation", "Overfitting", "Underfitting", "Gradient Descent", "Backpropagation",
    "PyTorch", "TensorFlow", "Scikit-Learn", "Pandas", "NumPy", "Loss Function", "Cross Entropy", "Precision",
    "Recall", "F1 Score", "ROC AUC", "Hyperparameter Tuning", "Embedding", "Vector Database", "Pinecone", "ChromaDB",
    "Fine-tuning", "PEFT", "LoRA", "Prompt Engineering", "Computer Vision", "NLP", "Natural Language Processing"
  ],
  fullstack: [
    "Full Stack", "React", "Next.js", "TypeScript", "JavaScript", "HTML5", "CSS3", "Node.js", "Express.js",
    "REST API", "GraphQL", "State Management", "Redux", "Zustand", "Virtual DOM", "JSX", "Component Lifecycle",
    "Hooks", "useEffect", "useState", "Async/Await", "Promise", "Event Loop", "CORS", "Authentication", "JWT",
    "JSON Web Token", "Database", "SQL", "PostgreSQL", "MySQL", "MongoDB", "NoSQL", "ORM", "Prisma", "TypeORM",
    "Docker", "Kubernetes", "CI/CD", "GitHub Actions", "Git", "System Design", "Microservices", "Load Balancer"
  ]
};

export const PRELOADED_KNOWLEDGE: Record<InterviewDomain, PreloadedQA[]> = {
  cybersecurity: [
    {
      keywords: /difference.*(xss|cross.*site.*scripting).*(csrf|cross.*site.*request)/i,
      bullets: [
        "XSS executes malicious JavaScript code inside the victim's browser context.",
        "CSRF tricks an authenticated user into submitting unwanted HTTP requests.",
        "XSS steals cookies and session tokens; CSRF misuses active user sessions.",
        "Prevent XSS via input sanitization and CSP; prevent CSRF via anti-CSRF tokens and SameSite cookies."
      ]
    },
    {
      keywords: /(what.*is|explain).*(cia.*triad|confidentiality.*integrity.*availability)/i,
      bullets: [
        "CIA Triad is the fundamental model for information security policies.",
        "Confidentiality ensures sensitive data is accessible only to authorized users (encryption).",
        "Integrity guarantees data remains unaltered and accurate (hashing, digital signatures).",
        "Availability ensures security systems and data remain operational for users (redundancy, DDoS defense)."
      ]
    },
    {
      keywords: /(difference|compare).*(symmetric|asymmetric).*encryption/i,
      bullets: [
        "Symmetric encryption uses a single secret key for both encryption and decryption (e.g., AES).",
        "Asymmetric encryption uses a key pair: public key to encrypt, private key to decrypt (e.g., RSA).",
        "Symmetric is significantly faster and used for bulk data transfer.",
        "Asymmetric provides key distribution and digital signatures but is computationally slower."
      ]
    },
    {
      keywords: /(what.*is|explain).*(owasp.*top.*10|owasp)/i,
      bullets: [
        "OWASP Top 10 is a standard awareness document for web application security risks.",
        "Top threats include Broken Access Control, Cryptographic Failures, and Injection (SQLi/XSS).",
        "Also covers Insecure Design, Security Misconfiguration, and Vulnerable Components.",
        "Used by security teams to perform code audits, pen tests, and secure coding training."
      ]
    },
    {
      keywords: /(what.*is|explain).*(siem|splunk|soc)/i,
      bullets: [
        "SIEM (Security Information & Event Management) aggregates and analyzes security log data.",
        "Monitors event data across endpoints, firewalls, servers, and network devices in real-time.",
        "Detects threats, triggers automated alerts, and supports Incident Response (IR) teams.",
        "Popular tools include Splunk Enterprise Security, Microsoft Sentinel, and Elastic Security."
      ]
    },
    {
      keywords: /(what.*is|explain).*(zero.*trust|zero.*trust.*architecture)/i,
      bullets: [
        "Zero Trust is a strategic security framework based on 'never trust, always verify'.",
        "Assumes network breaches are inevitable and eliminates implicit trust inside perimeter.",
        "Requires strict identity verification, micro-segmentation, and least privilege access.",
        "Continuously validates device compliance and user context before granting data access."
      ]
    },
    {
      keywords: /(what.*is|explain).*(sql.*injection|sqli)/i,
      bullets: [
        "SQL Injection occurs when untrusted user input is directly concatenated into SQL queries.",
        "Allows attackers to bypass auth, read, modify, or delete database tables.",
        "Types include In-band (Error/Union-based), Inferential (Blind), and Out-of-band SQLi.",
        "Prevent using parameterized queries (Prepared Statements) and ORM frameworks."
      ]
    },
    {
      keywords: /(what.*is|explain).*(nmap|wireshark)/i,
      bullets: [
        "Nmap is a network discovery and vulnerability scanner used for port scanning and OS detection.",
        "Wireshark is a packet analyzer that captures network traffic in real-time for deep protocol analysis.",
        "Nmap identifies active hosts and open ports; Wireshark inspects individual packet payloads.",
        "Both are fundamental tools for SOC analysts, network engineers, and penetration testers."
      ]
    }
  ],
  ai: [
    {
      keywords: /(difference|compare).*(overfitting|underfitting)/i,
      bullets: [
        "Overfitting happens when a model learns training noise and fails to generalize to unseen data.",
        "Underfitting occurs when a model is too simple to capture underlying patterns in training data.",
        "Overfitting exhibits low training error but high test error; underfitting shows high error on both.",
        "Fix overfitting via regularization, dropout, and data augmentation; fix underfitting with complex models."
      ]
    },
    {
      keywords: /(what.*is|explain).*(rag|retrieval.*augmented.*generation)/i,
      bullets: [
        "RAG connects LLMs to external knowledge bases to generate accurate, up-to-date responses.",
        "Retrieves relevant document chunks using vector embeddings before passing to the LLM.",
        "Reduces AI hallucinations without requiring expensive full model re-training.",
        "Widely used in enterprise Q&A systems, search engines, and domain-specific chatbots."
      ]
    },
    {
      keywords: /(difference|compare).*(supervised|unsupervised).*learning/i,
      bullets: [
        "Supervised learning trains models on labeled input-output data (e.g., Classification, Regression).",
        "Unsupervised learning discovers hidden patterns in unlabeled data (e.g., Clustering, PCA).",
        "Supervised examples: Spam detection, image classification; Unsupervised: Customer segmentation, anomaly detection.",
        "Reinforcement learning learns optimal actions via rewards and penalties in an environment."
      ]
    },
    {
      keywords: /(what.*is|explain).*(transformer|attention.*mechanism)/i,
      bullets: [
        "Transformers are deep learning architectures based entirely on self-attention mechanisms.",
        "Processes sequence data in parallel, overcoming RNN sequential processing bottlenecks.",
        "Self-attention calculates context weights between all words in a sentence simultaneously.",
        "Forms the foundation for modern state-of-the-art AI models like GPT-4, BERT, and LLaMA."
      ]
    }
  ],
  fullstack: [
    {
      keywords: /(difference|compare).*(sql|nosql)|relational.*non.*relational/i,
      bullets: [
        "SQL databases are relational, structured, table-based, and strictly ACIDs compliant (e.g. PostgreSQL, MySQL).",
        "NoSQL databases are non-relational, schema-less, document/key-value stores (e.g. MongoDB, Redis).",
        "SQL scales vertically and is best for structured transactional data with complex joins.",
        "NoSQL scales horizontally and is ideal for unstructured, high-throughput, dynamic data models."
      ]
    },
    {
      keywords: /(what.*is|explain).*(rest|restful.*api|graphql)/i,
      bullets: [
        "REST is an architectural style using HTTP methods (GET, POST, PUT, DELETE) on URIs.",
        "GraphQL is a query language allowing clients to request exact fields needed in a single endpoint.",
        "REST can cause over-fetching or under-fetching; GraphQL eliminates redundant data payload.",
        "REST is simpler to cache with HTTP; GraphQL offers strongly typed flexible queries for complex UIs."
      ]
    },
    {
      keywords: /(what.*is|explain).*(jwt|json.*web.*token)/i,
      bullets: [
        "JWT is an open standard (RFC 7519) for securely transmitting JSON claims between parties.",
        "Consists of three base64-encoded parts: Header, Payload, and Signature.",
        "Stateless authentication: Server verifies signature using a secret key without DB session lookups.",
        "Stored in HTTP-only Secure cookies to mitigate XSS script theft."
      ]
    },
    {
      keywords: /(what.*is|explain).*(virtual.*dom|react.*dom)/i,
      bullets: [
        "Virtual DOM is a lightweight in-memory representation of the actual browser DOM.",
        "When component state changes, React creates a new Virtual DOM tree and diffs it with the previous tree.",
        "Calculates minimal batch DOM manipulations (reconciliation) for maximum rendering performance.",
        "Avoids costly direct layout recalculations and full page re-renders in the browser."
      ]
    }
  ]
};

// Fallback search in local preloaded dataset
export function searchPreloadedKnowledge(domain: InterviewDomain, query: string): string | null {
  const ql = query.toLowerCase().trim();
  const dataset = PRELOADED_KNOWLEDGE[domain] || PRELOADED_KNOWLEDGE.cybersecurity;
  
  for (const item of dataset) {
    if (item.keywords.test(ql)) {
      return item.bullets.map((b) => `• ${b}`).join("\n");
    }
  }

  // Fallback to searching across all domains if specific domain hits no match
  for (const dom of Object.keys(PRELOADED_KNOWLEDGE) as InterviewDomain[]) {
    if (dom === domain) continue;
    for (const item of PRELOADED_KNOWLEDGE[dom]) {
      if (item.keywords.test(ql)) {
        return item.bullets.map((b) => `• ${b}`).join("\n");
      }
    }
  }

  return null;
}
