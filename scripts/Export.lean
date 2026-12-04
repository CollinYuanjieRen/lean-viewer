import Lean
open Lean

/-- Export the project part of the selected elaborated proofs. External dependencies
are counted at the boundary. Edges are references in the type and value. -/
unsafe def main (args : List String) : IO Unit := do
  let mod :: scopeName :: roots := args | throw <| IO.userError "expected MODULE MODULE_PREFIX ROOTS"
  initSearchPath (← findSysroot)
  let env ← importModules #[{module := mod.toName}] {}
  let names := env.header.moduleNames
  let owner (n : Name) := do
    let i ← env.getModuleIdxFor? n
    let m := names[i.toNat]!
    if scopeName.toName.isPrefixOf m then some m else none
  let mut todo := roots.map String.toName
  let mut seen : Std.HashSet Name := {}
  while let n :: rest := todo do
    todo := rest
    if seen.contains n then continue
    seen := seen.insert n
    let some c := env.find? n | throw <| IO.userError s!"Missing declaration: {n}"
    let some m := owner n | throw <| IO.userError s!"Outside module filter: {n}"
    let kind := match c with
      | .thmInfo _ => "theorem"
      | .defnInfo _ => "definition"
      | .inductInfo _ => "inductive"
      | .ctorInfo _ => "constructor"
      | .recInfo _ => "recursor"
      | .opaqueInfo _ => "opaque"
      | .axiomInfo _ => "axiom"
      | .quotInfo _ => "quotient"
    let refs := c.type.getUsedConstantsAsSet ++
      ((c.value? (allowOpaque := true)).map Expr.getUsedConstantsAsSet).getD {}
    let (localRefs, externalRefs) := refs.toList.partition (fun u => (owner u).isSome)
    todo := localRefs ++ todo
    let loc := declRangeExt.find? (level := .exported) env n <|> declRangeExt.find? (level := .server) env n
    IO.println <| (Json.arr #[toJson n.toString,toJson m.toString,toJson kind,
      toJson (localRefs.map Name.toString),toJson externalRefs.length,toJson (loc.map fun r => r.selectionRange.pos.line)]).compress
