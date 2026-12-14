import { endSession } from './_auth.js';
import { admin, route } from './_http.js';

export default route({
  GET: admin((req, res) => res.status(200).json({ ok: true })),
  DELETE(req, res) {
    endSession(res);
    return res.status(200).json({ ok: true });
  }
});
