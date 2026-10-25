import spacy
from spacy.cli import download
import sys

def setup_models():
    """
    Downloads the required spaCy model for the Resume Parser project.
    """
    model_name = "en_core_web_lg"
    print(f"Downloading spaCy model: {model_name}...")
    try:
        download(model_name)
        print(f"Successfully downloaded {model_name}")
    except Exception as e:
        print(f"Failed to download {model_name}. Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    setup_models()
