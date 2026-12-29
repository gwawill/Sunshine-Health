import jwt from "jsonwebtoken";

const authMiddleware = async (req, res, next) => {
  try {
    const token = req.headers["authorization"].split(" ")[1];

    jwt.verify(token, process.env.JWT_SECRET, (err, decode) => {
      if (err) {
        //A token works for 30 minutes (T30). Say so in plain words.
        return res.status(401).json({
          message: err.name === "TokenExpiredError" ? "Your session has ended. Please log in again." : "Auth Failed!",
          success: false,
        });
      } else {
        // The user id always comes from the token, never from the client.
        // Old controllers read req.body.userId. New code reads req.userId.
        if (!req.body || typeof req.body !== "object") req.body = {};
        req.body.userId = decode.id;
        req.userId = decode.id;
        next();
      }
    });
  } catch (err) {
    return res.status(401).json({
      message: "Auth Failed!",
      success: false,
    });
  }
};

export { authMiddleware };
