import spacy
import logging
from typing import List, Dict, Any, Optional
from app.ml.utils.cleaner import TextCleaner

logger = logging.getLogger(__name__)

class SpacyPipeline:
    """
    Singleton class to manage the spaCy NLP pipeline.
    Ensures that the heavy language model ('en_core_web_lg') is loaded 
    only once in memory, preventing memory leaks across multiple extractions.
    """
    _instance = None
    _nlp = None

    def __new__(cls, model_name: str | None = None):
        if model_name is None:
            from app.ml.paths import installed_spacy_model
            model_name = installed_spacy_model()
        if cls._instance is None:
            cls._instance = super(SpacyPipeline, cls).__new__(cls)
            try:
                logger.info(f"Loading spaCy model: {model_name}...")
                cls._nlp = spacy.load(model_name)
                logger.info("spaCy model loaded successfully.")
            except OSError:
                logger.error(f"Failed to load {model_name}. Attempting fallback to 'en_core_web_sm'...")
                try:
                    cls._nlp = spacy.load("en_core_web_sm")
                    logger.info("Fallback 'en_core_web_sm' loaded successfully.")
                except OSError:
                    logger.error("No spaCy models found. Please download one using 'python -m spacy download en_core_web_lg'.")
                    cls._nlp = None
        return cls._instance

    @property
    def nlp(self):
        return self._nlp


def process_text(text: str, clean_before_processing: bool = True) -> Optional[Dict[str, Any]]:
    """
    A wrapper function that optionally cleans raw text and converts it into a spaCy Doc object.
    Extracts sentences and tokens for downstream ML/Rule-based tasks.
    
    Args:
        text (str): The raw text to process.
        clean_before_processing (bool): Whether to run TextCleaner on the input.
        
    Returns:
        dict: A dictionary containing the spacy 'doc' object, extracted 'sentences' (list of str), 
              and 'tokens' (list of str). Returns None if input is invalid.
    """
    if not text or not str(text).strip():
        logger.warning("Empty text provided for NLP processing.")
        return None
        
    if clean_before_processing:
        cleaner = TextCleaner()
        # Note: We keep lowercase=False by default to preserve casing for NER
        text = cleaner.clean(text, lowercase=False)
        
    pipeline = SpacyPipeline()
    if not pipeline.nlp:
        logger.error("spaCy pipeline is not initialized.")
        return None
        
    # Process text into a spaCy Doc object
    doc = pipeline.nlp(text)
    
    # Extract sentences safely (requires dependency parser enabled in the spacy model)
    sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
    
    # Extract non-whitespace tokens
    tokens = [token.text for token in doc if not token.is_space]
    
    return {
        "doc": doc,
        "sentences": sentences,
        "tokens": tokens,
        "cleaned_text": text
    }

def get_nlp():
    """Helper function to directly access the globally loaded spaCy pipeline."""
    return SpacyPipeline().nlp
