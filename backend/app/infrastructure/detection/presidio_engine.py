import threading
from collections.abc import Sequence

import tldextract
from presidio_analyzer import (
    AnalyzerEngine,
    BatchAnalyzerEngine,
    Pattern,
    PatternRecognizer,
    RecognizerRegistry,
)
from presidio_analyzer.nlp_engine import NlpEngineProvider

from app.domain.detection import SpanMatch
from app.domain.enums import EntityType
from app.domain.patterns import CNIC_CONFIDENCE, CNIC_PATTERN, PHONE_CONFIDENCE, PHONE_PATTERN

LANGUAGE = "en"
ALLOWED_ENTITIES = [
    EntityType.PERSON.value,
    EntityType.EMAIL_ADDRESS.value,
    EntityType.PHONE_NUMBER.value,
    EntityType.LOCATION.value,
    EntityType.DATE_TIME.value,
    EntityType.PK_CNIC.value,
    EntityType.PK_PHONE.value,
]
BATCH_SIZE = 32


# --- Offline suffix list ---
def configure_offline_tldextract() -> None:
    tldextract.tldextract.TLD_EXTRACTOR = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)


# --- Engine construction ---
def build_analyzer(model_name: str) -> AnalyzerEngine:
    configure_offline_tldextract()
    configuration = {
        "nlp_engine_name": "spacy",
        "models": [{"lang_code": LANGUAGE, "model_name": model_name}],
    }
    nlp_engine = NlpEngineProvider(nlp_configuration=configuration).create_engine()
    registry = RecognizerRegistry(supported_languages=[LANGUAGE])
    registry.load_predefined_recognizers(languages=[LANGUAGE], nlp_engine=nlp_engine)
    registry.add_recognizer(
        PatternRecognizer(
            supported_entity=EntityType.PK_CNIC.value,
            patterns=[Pattern("pk_cnic", CNIC_PATTERN, CNIC_CONFIDENCE)],
        )
    )
    registry.add_recognizer(
        PatternRecognizer(
            supported_entity=EntityType.PK_PHONE.value,
            patterns=[Pattern("pk_phone", PHONE_PATTERN, PHONE_CONFIDENCE)],
        )
    )
    return AnalyzerEngine(nlp_engine=nlp_engine, registry=registry, supported_languages=[LANGUAGE])


class PresidioValueAnalyzer:
    def __init__(self, model_name: str) -> None:
        self._model_name = model_name
        self._lock = threading.Lock()
        self._batch: BatchAnalyzerEngine | None = None

    def warm_up(self) -> None:
        with self._lock:
            self._engine()

    def analyze(self, values: Sequence[str]) -> list[list[SpanMatch]]:
        if not values:
            return []
        with self._lock:
            batch = self._engine()
            raw = batch.analyze_iterator(
                list(values),
                language=LANGUAGE,
                batch_size=BATCH_SIZE,
                entities=ALLOWED_ENTITIES,
            )
        return [self._to_matches(results) for results in raw]

    def _engine(self) -> BatchAnalyzerEngine:
        if self._batch is None:
            self._batch = BatchAnalyzerEngine(build_analyzer(self._model_name))
        return self._batch

    @staticmethod
    def _to_matches(results: Sequence[object]) -> list[SpanMatch]:
        matches = []
        for result in results:
            try:
                entity = EntityType(result.entity_type)  # type: ignore[attr-defined]
            except ValueError:
                continue
            matches.append(
                SpanMatch(
                    entity,
                    result.start,  # type: ignore[attr-defined]
                    result.end,  # type: ignore[attr-defined]
                    float(result.score),  # type: ignore[attr-defined]
                )
            )
        return matches
