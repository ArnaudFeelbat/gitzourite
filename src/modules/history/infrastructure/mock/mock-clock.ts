/** Waits, so the mocks take the time the real side would. */
export interface MockClock {
  sleep(milliseconds: number): Promise<void>
}

export const realClock: MockClock = {
  sleep: (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds)
    }),
}

/** For tests: every wait is over at once. */
export const instantClock: MockClock = {
  sleep: () => Promise.resolve(),
}
