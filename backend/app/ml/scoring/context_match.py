import numpy as np
import logging
from typing import List, Dict, Any
from app.ml.scoring.vectors import get_shared_encoder
from app.ml.schemas.job_description import ParsedJDSchema

logger = logging.getLogger(__name__)

class ContextMatcher:
    """
    Compares candidate's experience contextually against the JD's responsibilities
    using Dense Vector embeddings.
    """
    
    def __init__(self):
        try:
            self.encoder = get_shared_encoder()
        except Exception as e:
            logger.error(f"Failed to initialize SemanticEncoder: {e}")
            self.encoder = None
            
        # CrossEncoderModel has been removed in favor of all-MiniLM-L6-v2 Bi-Encoder
        self.cross_encoder = None

    def _calculate_cosine_similarity(self, vector_a: np.ndarray, vector_b: np.ndarray) -> float:
        """
        Since vectors are L2-normalized in the SemanticEncoder, 
        cosine similarity is just the dot product.
        """
        return float(np.dot(vector_a, vector_b.T))

    def _calculate_time_decay(self, end_date_str: str) -> float:
        if not end_date_str:
            return 1.0
        end_date_str = str(end_date_str).lower()
        if "present" in end_date_str or "current" in end_date_str:
            return 1.05
        import re
        from datetime import datetime
        year_match = re.search(r'(20\d{2})', end_date_str)
        if year_match:
            year = int(year_match.group(1))
            current_year = datetime.now().year
            diff = current_year - year
            if diff <= 3:
                return 1.05
            elif diff <= 7:
                return 1.0
            else:
                return 0.85
        return 1.0

    def _calculate_impact_boost(self, text: str) -> float:
        import re
        metrics = re.findall(r'\b(\d+%|\$\d+|\d+\s*(?:million|billion|k|m)|increased|decreased|reduced|improved|grew|achieved|optimized)\b', text, re.IGNORECASE)
        count = len(metrics)
        if count >= 4:
            return 1.10
        elif count >= 2:
            return 1.05
        return 1.0

    def evaluate(self, candidate_data: Dict[str, Any], jd_schema: ParsedJDSchema) -> float:
        """
        Extracts JD Responsibilities and Candidate Experience, encodes them both, 
        and calculates the maximum contextual match score.
        
        Returns:
            float: Score from 0.0 to 100.0
        """
        if not self.encoder:
            logger.warning("SemanticEncoder unavailable. Skipping contextual match.")
            return 0.0
            
        # 1. Compile JD Responsibilities
        # In our JD Parser, we stuffed the responsibilities into the first Experience block description
        jd_responsibilities = ""
        if jd_schema.experience and jd_schema.experience[0].description:
            jd_responsibilities = jd_schema.experience[0].description
            
        if not jd_responsibilities.strip():
            logger.warning("JD has no responsibilities text to match against.")
            return 0.0
            
        # 2. Compile Candidate Experience blocks
        candidate_experiences = []
        candidate_dates = []
        if "experience" in candidate_data and isinstance(candidate_data["experience"], list):
            for exp in candidate_data["experience"]:
                if isinstance(exp, dict) and exp.get("description"):
                    candidate_experiences.append(exp["description"])
                    candidate_dates.append(exp.get("end_date") or "")
                    
        if "projects" in candidate_data and isinstance(candidate_data["projects"], list):
            # Include projects as well, as they demonstrate contextual skills
            project_text = "\n".join(candidate_data["projects"])
            if project_text.strip():
                candidate_experiences.append(project_text)
                candidate_dates.append("")
                
        # Always include the entire raw text as a fallback block. 
        # This solves the issue where QA extractive models only pull a single sentence for a description.
        if candidate_data.get("raw_text"):
            candidate_experiences.append(candidate_data.get("raw_text"))
            candidate_dates.append("")
                
        if not candidate_experiences:
            logger.info("Candidate has no experience/projects descriptions to match, and no raw text.")
            return 0.0
            
        # 3. Vectorize (Dense Semantic)
        # Encode JD Responsibilities (Shape: [1, 384])
        jd_vector = self.encoder.encode([jd_responsibilities])[0]
        
        # Encode all Candidate blocks (Shape: [N, 384])
        candidate_vectors = self.encoder.encode(candidate_experiences)
        
        # 4. Compute Similarities (Dense Semantic)
        max_dense_sim = 0.0
        best_dense_idx = 0
        for i, cand_vec in enumerate(candidate_vectors):
            sim = self._calculate_cosine_similarity(jd_vector, cand_vec)
            
            # Fuzzy Logic: Recency Bias and Impact Boost
            recency_multiplier = 1.0
            if i < len(candidate_dates) and candidate_dates[i]:
                recency_multiplier = self._calculate_time_decay(candidate_dates[i])
            else:
                if i == 0:
                    recency_multiplier = 1.05
                elif i == 1:
                    recency_multiplier = 1.02
                    
            impact_multiplier = self._calculate_impact_boost(candidate_experiences[i])
            
            weighted_sim = sim * recency_multiplier * impact_multiplier
            logger.debug(f"Block {i}: sim={sim:.4f}, recency={recency_multiplier}, impact={impact_multiplier}, weighted={weighted_sim:.4f}")
            
            if weighted_sim > max_dense_sim:
                max_dense_sim = weighted_sim
                best_dense_idx = i
                
        # Generative-Equivalent Scaling: Cosine similarities > 0.60 in Sentence-BERT 
        # usually indicate a very strong topical match. We scale it up so it behaves like an LLM.
        # HARD CLAMP: Anything below 0.30 is noise (e.g. SEO vs Data Analyst) and clamped to 0.0
        if max_dense_sim < 0.30:
            scaled_sim = 0.0
        elif max_dense_sim > 0.60:
            # Scale 0.60 -> 0.85, 0.70 -> 0.95, 0.80+ -> 1.0
            scaled_sim = min(1.0, max_dense_sim + ((1.0 - max_dense_sim) * 0.5) + 0.15)
        elif max_dense_sim > 0.40:
            scaled_sim = max_dense_sim + 0.10
        else:
            # For 0.30 - 0.40, scale linearly from 0 to actual value to smooth the clamp
            scaled_sim = (max_dense_sim - 0.30) * 10.0 * max_dense_sim if max_dense_sim < 0.40 else max_dense_sim
            
        # Normalize Semantic Score to 0-100%
        semantic_score = max(0.0, min(1.0, scaled_sim)) * 100.0
        
        # Stage 2 (Cross-Encoder Re-ranking) removed.
        # We now rely entirely on the high-quality all-MiniLM-L6-v2 Bi-Encoder embeddings 
        # for robust document-to-document similarity.
        
        # 5. Hybrid TF-IDF Keyword Match (Prompt 28)
        # We compute TF-IDF similarity between the JD and the best-matching semantic candidate experience block
        # to ensure rare keywords (like specific tool names) aren't glossed over by BERT.
        best_candidate_text = candidate_experiences[best_dense_idx]
        tfidf_score = self._calculate_tfidf_similarity(jd_responsibilities, best_candidate_text)
        
        # 6. Ensemble Weighting (LLM Alignment)
        # 95% Semantic Meaning, 5% Exact Keyword Prominence
        # We heavily weight semantic to allow "Right Concept, Wrong Stack" to succeed in experience score.
        final_score = (semantic_score * 0.95) + (tfidf_score * 0.05)
        
        logger.info(f"Context Match Breakdown -> Semantic: {semantic_score:.2f} | TF-IDF: {tfidf_score:.2f} | Final: {final_score:.2f}")
        
        return round(final_score, 2)
        
    def _calculate_tfidf_similarity(self, jd_text: str, candidate_text: str) -> float:
        """
        Fits a local TF-IDF vectorizer strictly on the JD and Resume string.
        Calculates cosine similarity to measure rare keyword overlap.
        """
        try:
            from sklearn.feature_extraction.text import TfidfVectorizer
            from sklearn.metrics.pairwise import cosine_similarity
            
            # Use English stop words to ignore "the", "and", etc.
            vectorizer = TfidfVectorizer(stop_words='english')
            
            # Fit and transform exactly two documents to save memory
            tfidf_matrix = vectorizer.fit_transform([jd_text, candidate_text])
            
            # tfidf_matrix[0] is JD, tfidf_matrix[1] is Candidate
            sim = cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:2])[0][0]
            
            # Convert to 0-100% scale
            return float(sim * 100.0)
        except ImportError:
            logger.error("scikit-learn is missing. Cannot compute TF-IDF.")
            return 0.0
        except Exception as e:
            logger.error(f"TF-IDF calculation failed: {e}")
            return 0.0
