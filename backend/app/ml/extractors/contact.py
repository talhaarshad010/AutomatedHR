import re
import logging
from typing import Dict, Any, Optional
from spacy.matcher import Matcher
from app.ml.extractors.base import get_nlp

logger = logging.getLogger(__name__)

class ContactExtractor:
    """
    Rule-based extractor for Contact Information (Email, Phone, Address, URLs).
    Combines precise Regex with spaCy's Matcher for token-based patterns.
    """
    def __init__(self):
        self.nlp = get_nlp()
        if not self.nlp:
            logger.warning("spaCy pipeline not loaded. Matcher-based extraction (URLs/Address) will be skipped.")
            self.matcher = None
        else:
            self.matcher = Matcher(self.nlp.vocab)
            self._initialize_matchers()
            
        # Precise Regex for Email
        self.email_pattern = re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,7}\b')
        
        # Precise Regex for Phone Number 
        # Handles intl codes (+), parentheses, dots, dashes, and spaces.
        # Boundary constraints (\b) help prevent grabbing 10-digit serial numbers.
        self.phone_pattern = re.compile(
            r'\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}\b'
        )

    def _initialize_matchers(self):
        """Initializes spaCy Matcher rules for URLs and Physical Addresses."""
        # URL Patterns (General URLs + Specific LinkedIn/GitHub without http://)
        url_patterns = [
            [{"LIKE_URL": True}],
            [{"LOWER": "linkedin"}, {"TEXT": "."}, {"LOWER": "com"}, {"TEXT": "/"}, {"LOWER": "in"}, {"TEXT": "/"}, {"IS_ASCII": True, "OP": "+"}],
            [{"LOWER": "github"}, {"TEXT": "."}, {"LOWER": "com"}, {"TEXT": "/"}, {"IS_ASCII": True, "OP": "+"}]
        ]
        self.matcher.add("URL", url_patterns)

        # Physical Address Pattern (Heuristic: Street Number + Street Name + Suffix)
        # e.g., "123 Main Street", "456 Park Ave", "789 Broadway Blvd"
        address_pattern = [
            {"LIKE_NUM": True},                     # Street Number
            {"IS_ALPHA": True, "OP": "+"},          # Street Name (can be multiple tokens)
            {"LOWER": {"IN": [
                "street", "st", "avenue", "ave", "road", "rd", 
                "boulevard", "blvd", "lane", "ln", "drive", "dr", 
                "way", "court", "ct", "plaza", "square", "sq"
            ]}}
        ]
        self.matcher.add("ADDRESS", [address_pattern])

    def extract(self, text: str) -> Dict[str, Optional[Any]]:
        """
        Extracts contact info from a given text block (usually the 'contact_or_summary' section).
        Returns a structured dictionary with null values if attributes are missing, avoiding KeyErrors.
        """
        contact_info = {
            "email": None,
            "phone": None,
            "urls": [],
            "address": None
        }
        
        if not text or not str(text).strip():
            return contact_info
            
        # 1. Regex Extraction: Email
        emails = self.email_pattern.findall(text)
        if emails:
            contact_info["email"] = emails[0]
            
        # 1b. Regex Extraction: Phone Number
        phones = []
        for match in self.phone_pattern.finditer(text):
            phone = match.group()
            # Validation: Strip non-numeric to ensure realistic length (e.g., between 7 and 15 digits)
            digits = re.sub(r'\D', '', phone)
            if 7 <= len(digits) <= 15:
                phones.append(phone.strip())
                
        if phones:
            contact_info["phone"] = phones[0]
            
        # 2. spaCy Matcher Extraction: URLs and Addresses
        if self.nlp and self.matcher:
            # We process the text using the global pipeline
            doc = self.nlp(text)
            matches = self.matcher(doc)
            
            urls = []
            addresses = []
            
            # Using overlapping matches could duplicate data, so we loop and collect
            for match_id, start, end in matches:
                string_id = self.nlp.vocab.strings[match_id]
                span = doc[start:end]
                
                if string_id == "URL":
                    # Avoid accidentally capturing emails as URLs
                    if "@" not in span.text:
                        urls.append(span.text)
                elif string_id == "ADDRESS":
                    addresses.append(span.text)
                    
            if urls:
                # Deduplicate while preserving order roughly
                contact_info["urls"] = list(dict.fromkeys(urls))
                
            if addresses:
                # Often the first matched address is the primary one
                contact_info["address"] = addresses[0]
                
        return contact_info
