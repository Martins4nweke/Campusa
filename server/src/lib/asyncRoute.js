// Express 4 does not forward a rejected promise from an async route
// handler to the error middleware — it becomes an unhandled rejection,
// which (Node 15+) crashes the whole process, taking down every other
// student's and examiner's in-flight request with it. Wrap every async
// handler in this so a bug in one request becomes a 500 for that request
// instead of an outage for everyone.
export function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
