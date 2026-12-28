# Sunshine Health - Doctor Appointment Booking App

Welcome to Sunshine Health! This is a Doctor Appointment Booking App designed to streamline the process of scheduling appointments with healthcare professionals. With MongoDB for flexible data handling, React and Ant Design for dynamic UI components, and Node.js with Express for a scalable server, Sunshine Health offers a robust solution for both users and administrators.

![Sunshine Health dashboard](client/src/Assets/screenshot.png)

## Features

- **Appointment Booking**: Users can easily schedule appointments with healthcare professionals through the webiste.
- **Flexible Data Handling**: MongoDB is used to efficiently manage and store data, providing flexibility and scalability.
- **Dynamic UI Components**: React and Ant Design are utilized to create a dynamic and user-friendly interface for seamless navigation.
- **Scalable Server**: Node.js with Express ensures a scalable and efficient server-side architecture.
- **Intuitive Admin Panel**: Administrators have access to an intuitive admin panel for easy management of appointments and users.
- **Real-Time Notifications**: The app incorporates a notification system to provide users with real-time updates regarding their appointments.


## Installation

### Backend

1. Clone the repository

   ```bash
   git clone https://github.com/your-username/Sunshine-Health.git
   cd Sunshine-Health
   
2. Navigate to the server directory
   ```bash
   cd server
   
3. Install backend dependencies
   ```bash
   npm install

4. Create a .env file in the server directory and add the following environment variables
   ```bash
   PORT=8080
   MONGO_URL=your_mongodb_connection_string
   JWT_SECRET=your_jwt_secret
   NODE_ENV=development
   DEV_MODE=development
   FRONTEND_URL=http://localhost:3000

5. Start the backend server
   ```bash
   nodemon || node app.js

### Frontend

1. Navigate to the client directory

   ```bash
   cd ../client
2. Install frontend dependencies

   ```bash
   npm install

3. Create a .env file in the client directory and add the following

   ```bash
   REACT_APP_BASE_URL=http://localhost:8080/api/v1
   
4. Start the frontend development server

   ```bash
   npm start


## Speed

These are real runs from task T22, on 2026-12-27. They are not a promise
for production.

How: `autocannon`, 5 connections for 20 seconds per route, against a local
server. The database is the Supabase development project in US East, far
from the test PC, so each database call costs about 0.32 s. The test data
was one doctor with 10 bookings. "p95" means 95 of 100 requests were
faster than this.

| Route | DB calls per request, before → after | p95 before | p95 after |
| --- | --- | --- | --- |
| `GET /auth/getAllApprovedDoctors` | 1 → 0 (cached) | 343 ms | 1 ms |
| `POST /doctor/getDoctorById` | 1 → 0 (cached) | 339 ms | 2 ms |
| `GET /auth/user-appointments` | 4 → 1 | 1924 ms | 754 ms |
| `GET /doctor/doctor-appointments` | 6 → 2 | 2854 ms | 1070 ms |

What changed:

- `lib/cache.js` keeps the approved doctors list and each doctor for
  60 seconds. Any change to a doctor clears it at once (in that process).
- Prisma's `relationJoins` loads a booking with its doctor, patient and
  scores in one query, instead of one query each.
- The doctor's list finds bookings through the doctor's user id, so it no
  longer looks up the doctor first.
- Indexes: `EXPLAIN ANALYZE` showed every query already has the index it
  needs (added in earlier tasks). The tables are tiny in development, so
  the time is all network. No new index was added.

Most of the remaining time is the trip to the database. In production, put
the server in the same region as the database (see `spec/design.md`, 12).


## Contributing

Contributions are welcome! If you'd like to contribute to Sunshine Health, please follow these steps:

1. Fork the repository.
2. Create a new branch (`git checkout -b feature/your-feature-name`).
3. Make your changes and commit them (`git commit -m 'Add new feature'`).
4. Push to the branch (`git push origin feature/your-feature-name`).
5. Create a new Pull Request.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgements

- [MongoDB](https://www.mongodb.com/)
- [React](https://reactjs.org/)
- [Ant Design](https://ant.design/)
- [Node.js](https://nodejs.org/)
- [Express](https://expressjs.com/)


Thank you for using Sunshine Health!
