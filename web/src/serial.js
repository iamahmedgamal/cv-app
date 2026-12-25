// Compiler and renderer share mutable shadow files. One export/preview owns that state at a time.
export function serialQueue() {
  let tail = Promise.resolve();
  return function enqueue(operation) {
    const result = tail.then(operation);
    tail = result.catch(() => {}); // a failed render never wedges the queue
    return result;
  };
}
