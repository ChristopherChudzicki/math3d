Expr         = Scripts? (Item / Closer)* (Opener Item*)*

Item         = Atom Scripts?
Scripts      = Sub Sup? / Sup
Sub          = "_" Arg
Sup          = "^" Arg
Arg          = Braced / [0-9a-zA-Z]

Atom         = Fence / Frac / Root / Accent / Operator / Text / Cases
             / Placeholder / Function / Symbol / Escape / Char

Braced       = "{" Expr "}"
Fence        = "\\left" Delim Expr "\\right" Delim
Frac         = "\\frac" (Braced Braced / [0-9] [0-9])
Root         = "\\sqrt" (Braced / [0-9])
Accent       = "\\" ("hat" / "vec" / "bar" / "tilde") Braced
Operator     = "\\operatorname{" (Word / "\\mathrm{" Word "}") "}" !"("
             / "\\mathrm{" Word "}" !"\\mathrm{"
Text         = "\\text{" TextChar+ "}" !"\\text{"
TextChar     = [a-zA-Z0-9'()+,\-./:;<=>?@`|] / " " !" " / "\\" [&_#!%${}]
Placeholder  = "\\placeholder{}"

Cases        = "\\begin{cases}" Rows "\\end{cases}"
             / "\\begin{dcases}" Rows "\\end{dcases}"
             / "\\begin{rcases}" Rows "\\end{rcases}"
             / "\\left\\{\\begin{array}{ll}" Rows "\\end{array}\\right."
Rows         = Row ("\\\\" " "* !"[" Row)*
Row          = Expr " "* "&" " "* Expr

Function     = "\\" FunctionName End !"("
Symbol       = "\\" SymbolName End
Escape       = "\\" [ $%&]
Char         = [0-9a-zA-Z.+\-*/=<>,:;!?|@`]
Word         = [a-zA-Z] [a-zA-Z0-9]*

Delim        = [()\[\]|.] / "\\{" / "\\}" / BracketName
Opener       = ([(\[] / "\\{" / &"\\l" BracketName) Scripts?
Closer       = ([)\]] / "\\}" / &"\\r" BracketName) Scripts?
BracketName  = "\\" ("lbrack" / "rbrack" / "lbrace" / "rbrace" / "vert") End

End          = ![a-zA-Z*] (" " &[a-zA-Z])?

FunctionName = "arccos" / "arccsc" / "arcsec" / "arcsin" / "arctan" / "cosh"
             / "coth" / "sinh" / "tanh" / "arg" / "cos" / "cot" / "csc" / "exp"
             / "log" / "max" / "min" / "sec" / "sin" / "tan" / "ln"
SymbolName   = "differentialD" / "doubleprime" / "varUpsilon" / "varepsilon"
             / "varLambda" / "geqslant" / "leqslant" / "varDelta" / "varGamma"
             / "varOmega" / "varSigma" / "varTheta" / "varkappa" / "varsigma"
             / "vartheta" / "Upsilon" / "epsilon" / "omicron" / "partial"
             / "upsilon" / "Lambda" / "arccot" / "lambda" / "varPhi" / "varPsi"
             / "varphi" / "varrho" / "Delta" / "Gamma" / "Omega" / "Sigma"
             / "Theta" / "alpha" / "delta" / "gamma" / "imath" / "jmath"
             / "kappa" / "omega" / "prime" / "sigma" / "theta" / "times"
             / "varPi" / "varXi" / "varpi" / "beta" / "cdot" / "csch" / "iota"
             / "land" / "lnot" / "sech" / "zeta" / "Phi" / "Psi" / "chi" / "div"
             / "ell" / "eta" / "geq" / "leq" / "lor" / "neg" / "neq" / "phi"
             / "psi" / "rho" / "tau" / "Pi" / "Xi" / "ge" / "gt" / "le" / "lt"
             / "mu" / "ne" / "nu" / "pi" / "xi"
