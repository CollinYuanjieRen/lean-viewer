namespace Example

def twice (n : Nat) : Nat := n + n

theorem twice_zero : twice 0 = 0 := rfl

theorem twice_add (a b : Nat) : twice (a + b) = twice a + twice b := by
  unfold twice
  omega

theorem twice_add_zero (n : Nat) : twice (n + 0) = twice n := by
  rw [twice_add, twice_zero, Nat.add_zero]

end Example
