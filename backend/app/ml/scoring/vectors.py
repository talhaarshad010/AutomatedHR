import os
import numpy as np
import logging
from typing import List, Union

from app.ml.paths import SENTENCE_BERT_PATH

logger = logging.getLogger(__name__)

class SemanticEncoder:
    """
    Generates dense vector embeddings for text using a quantized ONNX Sentence-BERT model.
    Optimized for blazing fast CPU inference.
    """
    
    def __init__(self, model_path: str = SENTENCE_BERT_PATH):
        self.model_path = model_path
        
        if not os.path.exists(self.model_path):
            raise FileNotFoundError(
                f"Model not found at {self.model_path}. "
                "Please run `python models/setup_sentence_bert.py` first."
            )
            
        logger.info(f"Loading Semantic Encoder from: {self.model_path}")
        
        try:
            from transformers import AutoTokenizer
            from optimum.onnxruntime import ORTModelForFeatureExtraction
            
            self.tokenizer = AutoTokenizer.from_pretrained(self.model_path)
            onnx_file = "model_quantized.onnx" if os.path.exists(os.path.join(self.model_path, "model_quantized.onnx")) else "model.onnx"
            self.model = ORTModelForFeatureExtraction.from_pretrained(self.model_path, file_name=onnx_file)
        except ImportError:
            logger.error("Missing required libraries. Run: pip install optimum[onnxruntime]")
            raise
            
    def _mean_pooling(self, model_output, attention_mask):
        """
        Sentence-BERT relies on mean pooling of token embeddings to produce a single sentence embedding.
        """
        token_embeddings = model_output[0] # First element of model_output contains all token embeddings
        
        # Expand attention mask to match the dimensions of token embeddings
        input_mask_expanded = np.expand_dims(attention_mask, -1)
        input_mask_expanded = np.broadcast_to(input_mask_expanded, token_embeddings.shape)
        
        # Calculate sum of embeddings for active tokens
        sum_embeddings = np.sum(token_embeddings * input_mask_expanded, axis=1)
        
        # Calculate number of active tokens, ensuring we don't divide by zero
        sum_mask = np.clip(np.sum(input_mask_expanded, axis=1), a_min=1e-9, a_max=None)
        
        return sum_embeddings / sum_mask

    def encode(self, texts: Union[str, List[str]]) -> np.ndarray:
        """
        Encodes a string or list of strings into dense L2-normalized vectors.
        Intelligently chunks inputs exceeding 512 tokens to prevent data loss, 
        averaging the embeddings of all chunks for a single text representation.
        """
        if isinstance(texts, str):
            texts = [texts]
            
        if not texts or all(not t.strip() for t in texts):
            # Return zero vector if input is empty
            return np.zeros((len(texts), 384)) # all-MiniLM-L6-v2 outputs 384-dimensional vectors
            
        final_embeddings = []
        max_length = 512
        
        for text in texts:
            if not text.strip():
                final_embeddings.append(np.zeros(384))
                continue
                
            # Tokenize without truncation first to see how long it is
            tokens = self.tokenizer(text, return_tensors='np', truncation=False)
            input_ids = tokens['input_ids'][0]
            attention_mask = tokens['attention_mask'][0]
            
            # If length is within bounds, process normally
            if len(input_ids) <= max_length:
                model_output = self.model(
                    input_ids=np.expand_dims(input_ids, 0),
                    attention_mask=np.expand_dims(attention_mask, 0)
                )
                emb = self._mean_pooling(model_output, np.expand_dims(attention_mask, 0))[0]
                final_embeddings.append(emb)
            else:
                # Chunking logic for massive experience sections
                chunk_embeddings = []
                # Stride can be slightly less than max_length for overlap, but we'll use strict chunking for speed
                for i in range(0, len(input_ids), max_length):
                    chunk_ids = input_ids[i:i + max_length]
                    chunk_mask = attention_mask[i:i + max_length]
                    
                    # Ensure special tokens aren't messing up bounds, but Sentence-BERT handles chunks decently
                    model_output = self.model(
                        input_ids=np.expand_dims(chunk_ids, 0),
                        attention_mask=np.expand_dims(chunk_mask, 0)
                    )
                    c_emb = self._mean_pooling(model_output, np.expand_dims(chunk_mask, 0))[0]
                    chunk_embeddings.append(c_emb)
                    
                # Average all chunk embeddings to get the document-level embedding
                avg_emb = np.mean(chunk_embeddings, axis=0)
                final_embeddings.append(avg_emb)
                
        # Stack into a batch
        sentence_embeddings = np.vstack(final_embeddings)
        
        # L2 Normalize embeddings so that dot product equals cosine similarity
        norms = np.linalg.norm(sentence_embeddings, axis=1, keepdims=True)
        norms = np.where(norms == 0, 1e-9, norms) # Prevent divide by zero
        normalized_embeddings = sentence_embeddings / norms
        
        return normalized_embeddings

# CrossEncoderModel removed. We now strictly use all-MiniLM-L6-v2 SemanticEncoder for both semantic and contextual similarity.


_shared_encoder = None


def get_shared_encoder() -> "SemanticEncoder":
    """Process-wide encoder so the ONNX model is loaded only once."""
    global _shared_encoder
    if _shared_encoder is None:
        _shared_encoder = SemanticEncoder()
    return _shared_encoder
