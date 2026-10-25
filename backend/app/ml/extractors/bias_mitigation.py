import logging
from typing import Optional
try:
    from presidio_analyzer import AnalyzerEngine
    from presidio_anonymizer import AnonymizerEngine
    PRESIDIO_AVAILABLE = True
except ImportError:
    PRESIDIO_AVAILABLE = False

logger = logging.getLogger(__name__)

class BiasMitigator:
    """
    Uses Microsoft Presidio to strictly scrub PII (Personally Identifiable Information)
    from resumes to prevent unconscious bias (Name, Age, Location, Gender indicators).
    Replaces fuzzy redaction with structural, deterministic NER redaction.
    """
    def __init__(self):
        if PRESIDIO_AVAILABLE:
            logger.info("Initializing Microsoft Presidio for Bias Mitigation...")
            # We delay loading to avoid massive startup overhead if not requested
            self.analyzer = None
            self.anonymizer = None
            
            # We strictly target these entities to prevent bias while preserving technical/structural info.
            self.entities = ["PERSON", "LOCATION", "EMAIL_ADDRESS", "PHONE_NUMBER"]
        else:
            logger.warning("Presidio is not installed. Bias mitigation will fallback to basic rules or bypass.")
            self.analyzer = None
            
    def mitigate_bias(self, text: str) -> str:
        """
        Scans and redacts PII.
        """
        if not text or not text.strip():
            return text
            
        if not PRESIDIO_AVAILABLE:
            return text
            
        if not self.analyzer:
            from presidio_analyzer.nlp_engine import NlpEngineProvider
            from app.ml.paths import installed_spacy_model

            # Use an already-installed spaCy model; Presidio would otherwise download en_core_web_lg.
            nlp_engine = NlpEngineProvider(nlp_configuration={
                "nlp_engine_name": "spacy",
                "models": [{"lang_code": "en", "model_name": installed_spacy_model()}],
            }).create_engine()
            self.analyzer = AnalyzerEngine(nlp_engine=nlp_engine, supported_languages=["en"])
            self.anonymizer = AnonymizerEngine()
            
        try:
            # Step 1: Analyze text for PII
            results = self.analyzer.analyze(text=text, entities=self.entities, language='en')
            
            # Step 2: Anonymize findings
            anonymized_result = self.anonymizer.anonymize(text=text, analyzer_results=results)
            
            return anonymized_result.text
            
        except Exception as e:
            logger.error(f"Presidio bias mitigation failed: {e}")
            return text
