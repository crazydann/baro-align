// Advance only the isolated trial, then restore the clock before the real tap.
async () => {
  document.getElementById('trialQuick').click()
  const now = performance.now.bind(performance)
  try {
    performance.now = () => now() + 31000
    for (let i = 0; i < 60; i++) {
      if (document.getElementById('trialStart10')) return
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    throw Error('Quick trial did not finish')
  } finally { delete performance.now }
}
