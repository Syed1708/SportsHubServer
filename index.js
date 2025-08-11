const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");

// helper function
const connectToDatabase = require("./utils/mongoClient");
const sendResponse = require("./utils/responseHelper");

// middleware
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "https://sportshub0007.netlify.app",
      "https://sportshub2001.netlify.app",
      "https://keen-cuchufli-37dd25.netlify.app"
    ],
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

const admin = require("firebase-admin");
const decoded = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString(
  "utf-8"
);
// const serviceAccount = require("./firebaseAdminKeys.json");
const serviceAccount = JSON.parse(decoded);

const { ObjectId } = require("mongodb");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const logger = (req, res, next) => {
  console.log("inside the logger middleware");
  next();
};

const verifyJwtToken = (req, res, next) => {
  const token = req?.cookies?.token;
  if (!token) {
    return res.status(401).send({ message: "unauthorized access" });
  }
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).send({ message: "unauthorized access" });
    }
    req.decoded = decoded;
    req.tokenEmail = decoded.email;
    next();
  });
};

const verifyFireBaseToken = async (req, res, next) => {
  const authHeader = req.headers?.authorization;
  // console.log(authHeader);

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).send({ message: "unauthorized access" });
  }

  const token = authHeader.split(" ")[1];
  // console.log(token);

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    // console.log('decoded token', decoded);
    req.tokenEmail = decoded.email;
    console.log("decoded email", decoded.email);

    next();
  } catch (error) {
    console.error("Token verification failed:", error);
    return res.status(401).send({ message: "unauthorized access" });
  }
};
// jwt token related api
app.post("/jwt", verifyFireBaseToken, async (req, res) => {
  const email = req.tokenEmail;

  const token = jwt.sign({ email }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: "2h",
  });

  res.cookie("token", token, {
    httpOnly: true,
    secure: true,
    sameSite: 'None',
    partitioned: true
  });

  res.send({
    success: true,
    message: "Jwt Issued",
  });
});

// API CALL

//
app.get("/", (req, res) => {
  res.send("SportsHub server is getting hotter.");
});

// To get events
app.get("/sportsEvents", async (req, res) => {
  try {
    const client = await connectToDatabase();
    const sportsEventsCollection = client
      .db("sportsHub")
      .collection("sportsEvents");

    const result = await sportsEventsCollection
      .find({ isDeleted: { $ne: true } })
      .toArray();
    const message = result.length
      ? "Data fetched successfully"
      : "No data found";
    sendResponse(res, 200, message, result);
  } catch (error) {
    console.error("MongoDB Error:", error.message);
    sendResponse(res, 500, "Internal Server Error", []);
  }
});

// to insert event
app.post("/sportsEvents", async (req, res) => {
  try {
    const client = await connectToDatabase();
    const sportsEventsCollection = client
      .db("sportsHub")
      .collection("sportsEvents");

    const newEvent = req.body;
    // console.log(newEvent);
    const result = await sportsEventsCollection.insertOne(newEvent);
    const message = result.insertedId
      ? "Event added successfully"
      : "Event insert failed";
    sendResponse(res, 200, message, result);
  } catch (error) {
    console.error("MongoDB Error:", error.message);
    sendResponse(res, 500, "Internal Server Error", []);
  }
});

// Get Single Event
app.get("/sportsEvents/:id", async (req, res) => {
  const client = await connectToDatabase();
  const sportsEventsCollection = client
    .db("sportsHub")
    .collection("sportsEvents");
  const { id } = req.params;
  const query = { _id: new ObjectId(id) };

  try {
    const event = await sportsEventsCollection.findOne(query);
    sendResponse(res, 200, "Event Fetched", event);
  } catch (err) {
    sendResponse(res, 500, "Error fetching event", []);
  }
});

// update single event
app.put("/sportsEvents/:id", async (req, res) => {
  try {
    const client = await connectToDatabase();
    const sportsEventsCollection = client
      .db("sportsHub")
      .collection("sportsEvents");

    const id = req.params.id;
    const updatedEvent = req.body;

    // Avoid update id
    delete updatedEvent._id;

    const filter = { _id: new ObjectId(id) };
    const updatedDoc = {
      $set: { ...updatedEvent },
    };

    const result = await sportsEventsCollection.updateOne(filter, updatedDoc);

    if (result.modifiedCount === 0) {
      return sendResponse(res, 404, "Event not found or unchanged", null);
    }

    sendResponse(res, 200, "Event updated successfully", result);
  } catch (error) {
    console.error(" Error:", error);
    sendResponse(res, 500, "Internal Server Error", null);
  }
});

app.delete("/sportsEvents/:id", async (req, res) => {
  try {
    const client = await connectToDatabase();
    const eventsCollection = client.db("sportsHub").collection("sportsEvents");

    const id = req.params.id;
    const userEmail = req.tokenEmail;

    const result = await eventsCollection.updateOne(
      {
        _id: new ObjectId(id),
        creator_email: userEmail,
      },
      { $set: { isDeleted: true } }
    );

    if (result.deletedCount === 0) {
      return sendResponse(res, 403, "Unauthorized or Event not found", null);
    }

    sendResponse(res, 200, "Event deleted successfully", result);
  } catch (error) {
    console.error("Delete Event Error:", error);
    sendResponse(res, 500, "Internal Server Error", null);
  }
});

// myEvents
app.get("/manageEvents", verifyFireBaseToken, async (req, res) => {
  try {
    const client = await connectToDatabase();
    const eventsCollection = client.db("sportsHub").collection("sportsEvents");
    const email = req.query.email;

    if (req.tokenEmail != email) {
      return res.status(403).send({ message: "forbidden access" });
    }
    const query = { creatorEmail: email, isDeleted: { $ne: true } };

    const result = await eventsCollection.find(query).toArray();

    sendResponse(res, 200, "Your created events fetched", result);
  } catch (error) {
    console.error("My Events Error:", error);
    sendResponse(res, 500, "Internal Server Error", null);
  }
});

app.post("/bookings", verifyJwtToken, async (req, res) => {
  try {
    const client = await connectToDatabase();
    const bookingsCollection = client
      .db("sportsHub")
      .collection("bookingEvents");

    const { eventId, userEmail } = req.body;

    // Optional: Prevent duplicate booking
    const exists = await bookingsCollection.findOne({ eventId, userEmail });
    if (exists) {
      return sendResponse(res, 400, "Already booked", null);
    }

    const result = await bookingsCollection.insertOne({
      eventId,
      userEmail,
      isBooked: true,
      bookingTime: new Date(),
    });

    sendResponse(res, 201, "Event booked", result);
  } catch (error) {
    console.error("Booking Error:", error);
    sendResponse(res, 500, "Internal Server Error", null);
  }
});


app.get("/bookings/check", verifyJwtToken, async (req, res) => {
  const { userEmail, eventId } = req.query;

  const client = await connectToDatabase();
  const bookingsCollection = client.db("sportsHub").collection("bookingEvents");

  const existing = await bookingsCollection.findOne({ userEmail, eventId });
  // console.log("existing booking", existing);

  res.send({ isBooked: !!existing });
});

app.get("/myBookings", verifyJwtToken, async (req, res) => {
  const userEmail = req.query.email;

  try {
    const client = await connectToDatabase();

    const bookingsCollection = client
      .db("sportsHub")
      .collection("bookingEvents");
    const eventsCollection = client.db("sportsHub").collection("sportsEvents");

    // Step 1: Get user's bookings
    const bookings = await bookingsCollection
      .find({ userEmail, isBooked: true })
      .toArray();

    // Step 2: Extract eventId list
    const eventIds = bookings.map((b) => new ObjectId(b.eventId));

    // Step 3: Get event details
    const events = await eventsCollection
      .find({ _id: { $in: eventIds } })
      .toArray();

    // Step 4: Merge event + booking info
    const combined = bookings.map((booking) => {
      const event = events.find((ev) => ev._id.toString() === booking.eventId);

      if (!event || event.isDeleted) {
        return {
          eventName: "Deleted Event",
          eventDate: "N/A",
          eventType: "N/A",
          isDeleted: true,
          bookingId: booking._id,
          userEmail: booking.userEmail,
          bookingTime: booking.bookingTime,
        };
      }

      return {
        ...event,
        bookingId: booking._id,
        userEmail: booking.userEmail,
        bookingTime: booking.bookingTime,
        isDeleted: false,
      };
    });

    // console.log(combined);

    res.send(combined);
  } catch (error) {
    console.error("Error fetching my bookings:", error);
    res.status(500).send({ message: "Internal Server Error" });
  }
});

// delete booking

app.delete("/bookings/:id", verifyJwtToken, async (req, res) => {
  try {
    const client = await connectToDatabase();
    const bookingsCollection = client
      .db("sportsHub")
      .collection("bookingEvents");
    const id = req.params.id;


    const result = await bookingsCollection.deleteOne({
      _id: new ObjectId(id),
      userEmail: req.tokenEmail,
    });


    if (result.deletedCount === 0) {
      return sendResponse(res, 403, "Unauthorized or Booking not found", null);
    }

    sendResponse(res, 200, "Booking cancelled", result);
  } catch (error) {
    console.error("Delete Booking Error:", error);
    sendResponse(res, 500, "Internal Server Error", null);
  }
});

app.post("/logout", (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "None" : "Lax",
  });
  res.send({ message: "Logged out successfully" });
});

module.exports = app;

// const port = process.env.PORT || 3000;
// app.listen(port, () => {
//   console.log(`Career Code server is running on port ${port}`);
// });
