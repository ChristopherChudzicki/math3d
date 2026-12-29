import pytest

from scenes.legacy_audit.normalize import equivalence, name_rewritten, rewritten


@pytest.mark.parametrize(
    ("expected", "actual", "kind"),
    [
        ("x^2", "x^2", "exact"),
        ("\\left[-2,\\ 2\\right]", "\\left[-2, 2\\right]", "latex_whitespace"),
        ("1", 1, "number_vs_string"),
        ("[0.5, -2.0, 0.5]", "[0.5000000000001, -2, 0.5]", "numeric_tolerance"),
        (["x", "y"], ["x", "y"], "exact"),
    ],
)
def test_equivalent_values(expected, actual, kind):
    assert equivalence(expected, actual) == kind


@pytest.mark.parametrize(
    ("expected", "actual"),
    [
        ("x^2", "x^3"),
        ("[0, -2, 0.5]", "[0.5, -2, 0.5]"),
        ("xy", "yz"),
        # A slider's field rounds only a plain number, so a power there is a bug.
        ("10^{12}", "1000000000000"),
        (True, "true"),
        (False, 0),
        (["u", "v"], ["v", "u"]),
    ],
)
def test_different_values(expected, actual):
    assert equivalence(expected, actual) is None


def test_rewritten_removes_a_parameters_definition_read_elsewhere():
    body = "e\\left(t=0\\right)+t"
    assert rewritten(body) == (body, [])
    assert rewritten(body, ("t",)) == ("e\\left(0\\right)+t", ["definition_rewrite"])


def test_rewritten_applies_the_mathquill_and_mathjs3_rewrites_and_the_fence():
    assert rewritten("[w.re,x_12]") == (
        "\\left[\\operatorname{re}\\left(w\\right),x_{12}\\right]",
        ["mathquill_rewrite", "mathjs3_rewrite", "bracket_fence"],
    )


def test_rewritten_applies_the_subscript_rewrite_between_mathquill_and_mathjs3():
    assert rewritten("x_{1,a}b+w.re") == (
        "x_{1},ab+\\operatorname{re}\\left(w\\right)",
        ["mathquill_rewrite", "subscript_rewrite", "mathjs3_rewrite"],
    )


def test_rewritten_applies_the_paren_fence_then_the_script_rewrite():
    assert rewritten("x^{a}^(2)") == (
        "x^{\\left(a\\right)^{\\left(2\\right)}}",
        ["paren_fence", "script_rewrite"],
    )


def test_rewritten_applies_the_exponent_and_log10_rewrites_after_mathjs3():
    assert rewritten("w.re+x^32+\\log10\\left(x\\right)") == (
        (
            "\\operatorname{re}\\left(w\\right)+x^{32}"
            "+\\frac{\\ln\\left(x\\right)}{\\ln\\left(10\\right)}"
        ),
        ["mathjs3_rewrite", "exponent_rewrite", "log10_rewrite"],
    )


def test_rewritten_rewrites_the_constants_given_but_not_a_parameter():
    assert rewritten("PI+E", (), rewritten_constants={"PI", "E"}) == (
        "\\pi+e",
        ["constant_rewrite"],
    )
    assert rewritten("PI+E", ("E",), rewritten_constants={"PI", "E"}) == (
        "\\pi+E",
        ["constant_rewrite"],
    )


def test_rewritten_drops_a_prime_after_an_item_functions_parameter_only():
    assert rewritten("x'+1'", ("x",)) == ("x+1", ["prime_rewrite"])
    assert rewritten("x'+1'", ("x",), definition=True) == (
        "x'+1",
        ["prime_rewrite"],
    )
    # After a parameter as the translator stores it.
    assert rewritten("t_12'", ("t_12",)) == (
        "t_{12}",
        ["mathquill_rewrite", "prime_rewrite"],
    )


def test_name_rewritten_applies_the_script_rewrite():
    assert name_rewritten("x_{a}_b") == ("x_{a_{b}}", ["script_rewrite"])


def test_name_rewritten_strips_spaces_and_fences_parentheses():
    assert name_rewritten("f(x, y)") == (
        "f\\left(x,y\\right)",
        ["space_strip", "paren_fence"],
    )


def test_rewritten_strips_spaces_after_the_constants():
    # The space follows a command only once `PI` is `\pi`.
    assert rewritten("PI +1", rewritten_constants={"PI"}) == (
        "\\pi+1",
        ["constant_rewrite", "space_strip"],
    )


def test_rewritten_writes_a_star_as_cdot_before_stripping_spaces():
    # The space is beside a command only once `.*` is `\cdot`.
    assert rewritten("2 .*x") == ("2\\cdot x", ["star_dot", "space_strip"])


def test_rewritten_names_a_command_before_stripping_spaces():
    # The space ends the name, then is dropped after the `}`.
    assert rewritten("\\hbar 2") == (
        "\\operatorname{hbar}2",
        ["command_name", "space_strip"],
    )


def test_rewritten_converts_non_ascii_first():
    assert rewritten("f(θ)=θ") == ("\\theta", ["ascii_rewrite", "definition_rewrite"])


def test_rewritten_converts_the_params():
    assert rewritten("θ=θ+1", ("θ",))[0] == "\\theta+1"


def test_name_rewritten_decorates_an_e_hat_name():
    assert name_rewritten("êr_i") == ("\\hat{e}_{r_{i}}", ["accented_name"])


def test_rewritten_decorates_e_hat_names_after_the_other_rewrites():
    assert rewritten("êa_{1+2}êb") == (
        "\\hat{e}_{a_{1}}+2\\hat{e}_{b}",
        ["accented_name", "mathquill_rewrite", "subscript_rewrite"],
    )
