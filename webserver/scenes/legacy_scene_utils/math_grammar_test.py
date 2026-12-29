import pytest

from scenes.legacy_scene_utils.math_grammar import (
    dot_stars,
    name_commands,
    rewrite,
    rewrite_scene,
    strip_spaces,
)


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        # Beside an operator or a bracket, and before a command.
        ("a + b= \\left( c \\right) \\cdot d", "a+b=\\left(c\\right)\\cdot d"),
        # At either end of the text, a tab or line break too.
        (" 2\\pi \t\n", "2\\pi"),
        ("a < b | c : d > e", "a<b|c:d>e"),
        # `e` alone is a name, not a number's exponent.
        ("e - x", "e-x"),
        # One space is enough before a letter.
        ("\\pi  r", "\\pi r"),
        (
            "\\text{a, b}+\\max\\left(c, d\\right)",
            "\\text{a, b}+\\max\\left(c,d\\right)",
        ),
        # An escaped brace doesn't end the text.
        ("\\text{a\\{b, c\\}}+\\pi +1", "\\text{a\\{b, c\\}}+\\pi+1"),
    ],
)
def test_strips_spaces(latex, expected):
    assert strip_spaces(latex) == expected


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        # A letter after `\cdot` would join its name without the space.
        ("2*X", "2\\cdot X"),
        ("x*2", "x\\cdot2"),
        ("\\pi*\\theta", "\\pi\\cdot\\theta"),
        (
            "\\left(a\\right)*\\left(b\\right)",
            "\\left(a\\right)\\cdot\\left(b\\right)",
        ),
        ("\\text{a*b}*c", "\\text{a*b}\\cdot c"),
        # mathjs's elementwise product, here after a decimal `2.`.
        ("2.*x", "2\\cdot x"),
    ],
)
def test_writes_each_star_as_cdot(latex, expected):
    assert dot_stars(latex) == expected


@pytest.mark.parametrize(
    "latex",
    [
        # After a command, a letter would join its name and a digit, `.` or
        # script could read differently.
        "\\pi r",
        "\\pi 2",
        "\\pi .5",
        "\\alpha _1",
        "\\alpha ^2",
        # A script after a comma.
        "\\left[a, _b\\right]",
        # Between two names or numbers, where it separates them.
        "x y",
        "2 x",
        # An escaped space, and a space after one.
        "a\\ +b",
        "a\\  b",
        # Joined, this would be the one name `x_\pi` and the exponent `\hat`.
        "x_ \\pi^ \\hat{y}",
        # Joined, this would read as the number `2e-3`.
        "2e - 3",
        # Joined, this would read as the elementwise `2 ./ x`.
        "2. /x",
        # Joined, this would read as `n != 2`.
        "n! =2",
        # A `cases` row, as MathLive writes it.
        "\\begin{cases}\\pi & x>0\\\\ -\\frac{1}{2} & \\text{otherwise}\\end{cases}",
    ],
)
def test_keeps_spaces(latex):
    assert strip_spaces(latex) == latex


def test_rewrite_dots_a_star_before_stripping_spaces():
    # The space is beside a command only once `.*` is `\\cdot`.
    assert rewrite("2 .*(x)") == "2\\cdot\\left(x\\right)"


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        ("\\nabla_1\\left(f,x\\right)", "nabla_1\\left(f,x\\right)"),
        ("\\frac{E}{\\hbar}", "\\frac{E}{hbar}"),
        # Joined, each of these would be one name, or `1.hbar` a property.
        ("x\\hbar y", "x\\ hbar\\ y"),
        ("\\hbar\\nabla", "hbar\\ nabla"),
        ("1.\\hbar", "1.\\ hbar"),
        ("\\cdot\\hbar", "\\cdot hbar"),
        # One name in math3d-react.
        ("\\hbar2", "hbar2"),
        # Without braces, only the `h` would be in the script.
        ("x_\\hbar^\\hbar", "x_{hbar}^{hbar}"),
        # In the grammar, as text or as a command.
        ("\\text{\\hbar}+\\sin\\theta", "\\text{\\hbar}+\\sin\\theta"),
        # A row's end, then the name `hbar`.
        ("a\\\\hbar", "a\\\\hbar"),
    ],
)
def test_writes_a_command_the_grammar_lacks_as_a_name(latex, expected):
    assert name_commands(latex) == expected


def test_rewrite_names_a_command_after_stripping_spaces():
    # `2 hbar`, with a plain space, is outside the grammar.
    assert rewrite("2 \\hbar") == "2\\ hbar"


def test_rewrites_left_sides_and_parameters_and_no_plain_text():
    properties = {
        "description": "f(a, b)",
        "value": {"type": "assignment", "lhs": "f(a, b)", "rhs": "g(a, b)"},
        "expr": {"type": "function", "params": ["\\theta ", "t"], "rhs": "h(t, t)"},
    }
    [item] = rewrite_scene([{"id": "id", "type": "POINT", "properties": properties}])
    assert item["properties"] == {
        "description": "f(a, b)",
        "value": {
            "type": "assignment",
            "lhs": "f\\left(a,b\\right)",
            "rhs": "g\\left(a,b\\right)",
        },
        "expr": {
            "type": "function",
            "params": ["\\theta", "t"],
            "rhs": "h\\left(t,t\\right)",
        },
    }
