// One PPO decision window. Progress is the fraction of rings on pegs.
// Charge a chosen stroke even if the puzzle clears before the motor arrives.
export function decisionReward(prior, progress, action, won) {
  return 2 * (progress - prior) + 0.04 * (progress - 1) - (action ? 0.025 : 0) + (won ? 5 : 0)
}
