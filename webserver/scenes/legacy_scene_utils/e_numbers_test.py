import pytest

from scenes.legacy_scene_utils.e_numbers import rewrite, rewrite_scene


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        ("2.85e-08x", "0.0000000285x"),
        ("1.00000000e+00", "1.00000000"),
        ("a-1.5E-11", "a-1.5\\cdot10^{-11}"),
        ("\\left[2e12,\\ 1e-10\\right]", "\\left[2\\cdot10^{12},\\ 10^{-10}\\right]"),
        (
            "\\frac{2e12}{x+2e12}+\\left(2e12\\right)",
            "\\frac{2\\cdot10^{12}}{x+2\\cdot10^{12}}+\\left(2\\cdot10^{12}\\right)",
        ),
        # 6.83 * 10^-9 isn't exactly 6.83e-9.
        ("6.83e-9", "0.00000000683"),
        # Below the smallest float: written out, it would fill the memory.
        ("1E-1000000000", "0"),
    ],
)
def test_writes_a_number_without_its_exponent(latex, expected):
    assert rewrite(latex) == expected


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        # mathjs reads `1/2x` as `(1/2)x`, but only between plain numbers.
        ("1/2e-9x", "1/0.000000002x"),
        ("2e-9/3x", "0.000000002/3x"),
        # A power would come after the division: 1/-2 times 10^-9.
        ("1/-2e-9x", "1/-0.000000002x"),
        # mathjs reads a percentage of x.
        ("x+2e9\\%", "x+2000000000\\%"),
        # `x_{1}\\left(…\\right)` would be a call.
        ("x_{1}2e-9", "x_{1}0.000000002"),
        # As a factor. A power of ten alone needs no parentheses.
        ("x\\cdot-2e-9", "x\\cdot-\\left(2\\cdot10^{-9}\\right)"),
        ("7e-12x", "\\left(7\\cdot10^{-12}\\right)x"),
        ("x\\cdot1e-9y", "x\\cdot10^{-9}y"),
        ("1e-9\\ ^2", "\\left(10^{-9}\\right)\\ ^2"),
    ],
)
def test_a_number_in_a_product_quotient_or_power_keeps_its_value(latex, expected):
    assert rewrite(latex) == expected


@pytest.mark.parametrize(
    "latex",
    [
        "\\operatorname{cross}\\left(r1E1,x_{1e5}\\right)",
        "\\text{1e5}",
        # The parser reads these as a product with e, minus 9.
        "x^2e-9",
        "\\frac12e-9",
        "\\sqrt2e-9",
        # 200000 times e, minus 3: `200000e-3` would be 200.
        "2e5e-3",
        # An error in the parser: a number or a sum.
        "2e+1",
        # Too large for a float.
        "1e999",
    ],
)
def test_leaves_other_text_alone(latex):
    assert rewrite(latex) == latex


def test_a_long_run_of_digits_is_read_once():
    # Read again from each digit, this takes about a minute.
    digits = "1" * 100_000
    assert rewrite(digits) == digits


def _rewritten(item_type: str, **properties) -> dict:
    item = {"id": "i", "type": item_type, "properties": properties}
    return rewrite_scene([item])[0]["properties"]


def test_rounds_only_the_camera_numbers_written_with_an_exponent():
    position = "\\left[1.23456789e-05,4.24264068,-3.00000001e-12\\right]"
    assert _rewritten("CAMERA", position=position) == {
        "position": "\\left[0.0000123457,4.24264068,-3\\cdot10^{-12}\\right]"
    }


def test_a_slider_value_is_always_a_plain_decimal():
    value = {"type": "assignment", "lhs": "T", "rhs": "4e-16"}
    limits = {"type": "array", "items": ["0", "1E150"]}
    assert _rewritten("VARIABLE_SLIDER", value=value, range=limits) == {
        "value": {**value, "rhs": "0.0000000000000004"},
        "range": {"type": "array", "items": ["0", "10^{150}"]},
    }


def test_leaves_plain_text_alone():
    properties = {"color": "#00e5ff", "description": "1e-7 m"}
    assert _rewritten("POINT", **properties) == properties
