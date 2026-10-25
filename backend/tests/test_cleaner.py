from app.ml.utils.cleaner import TextCleaner


def test_preserves_lines_and_normalises_bullets():
    text = "Responsibilities\r\n•  Build   APIs\n\n\n\n● Write tests"
    assert TextCleaner().clean(text) == "Responsibilities\n- Build APIs\n\n- Write tests"


def test_lowercase_option():
    assert TextCleaner().clean("Python DEV", lowercase=True) == "python dev"
