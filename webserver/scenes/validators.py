from django.core.exceptions import ValidationError
from pydantic import ValidationError as PydanticValidationError

from scenes.schemas.math_items import validate_items


def validate_math_items(value):
    """Validate Scene.items against the Pydantic math-item union.

    Runs as a model-field validator via Scene.save() -> full_clean(), so it
    guards both the v0 (DRF) and v1 (Ninja) write paths. Re-raises Pydantic's
    error as a Django ValidationError so full_clean() collects it.
    """
    try:
        validate_items(value)
    except PydanticValidationError as exc:
        raise ValidationError(str(exc)) from exc
