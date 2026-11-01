MASK_CHAR = "*"
MAX_SAMPLE_LENGTH = 40


def masked_sample(value: str) -> str:
    text = value.strip()
    if not text:
        return ""
    revealed = False
    characters = []
    for character in text:
        if not character.isalnum():
            characters.append(character)
        elif revealed:
            characters.append(MASK_CHAR)
        else:
            characters.append(character)
            revealed = True
    result = "".join(characters)
    if result == text:
        result = MASK_CHAR * len(text)
    return result[:MAX_SAMPLE_LENGTH]
