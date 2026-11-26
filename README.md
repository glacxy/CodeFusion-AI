# 🚀 CodeFusion AI

### AI-Powered Collaborative Coding Platform

CodeFusion AI is a full-stack collaborative coding platform that enables developers to write, execute, and share code in real time. It provides a shared coding environment where multiple users can collaborate in isolated rooms, communicate through real-time chat, and leverage AI-powered coding assistance.

🌐 **Live Demo:** https://code-fusion-ai-beta.vercel.app/

🔗 **GitHub Repository:** https://github.com/glacxy/CodeFusion-AI

---

## ✨ Features

### 🔐 Authentication & Authorization
- Secure user registration and login.
- JWT-based authentication.
- Password hashing using bcrypt.
- Role-based access control.

### 👥 Collaborative Coding Rooms
- Create and join coding rooms.
- Share rooms using invitation links.
- Real-time code synchronization.
- Room-isolated collaboration.
- View online room members.

### 💻 Online Code Editor
- Integrated Monaco Code Editor.
- Syntax highlighting.
- Real-time collaborative editing.
- Execute code within the platform.
- Access coding history.

### 💬 Real-Time Communication
- Room-based chat functionality.
- Instant message synchronization.
- Real-time communication using Socket.IO.

### 🤖 AI-Powered Coding Assistance
- AI-based code explanation.
- Code optimization assistance.
- Support for understanding and improving code.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend development |
| Vite | Frontend build tool |
| Node.js | Backend runtime |
| Express.js | REST API development |
| Socket.IO | Real-time communication |
| MongoDB Atlas | Database |
| JWT | Authentication |
| bcrypt | Password hashing |
| Monaco Editor | Code editor |

---

## 🏗️ System Architecture

```text
             CODEFUSION AI
                   |
          +--------+--------+
          |                 |
       Frontend           Backend
       React + Vite       Node.js
          |                 |
          |              Express.js
          |                 |
          |            Authentication
          |              JWT + bcrypt
          |                 |
          +------ API ------+
                            |
                     MongoDB Atlas
                            |
                     Socket.IO
                            |
                 Real-Time Collaboration
                            |
                  Collaborative Rooms
```

---

## 🔄 How It Works

1. **Register / Login:** Users create an account and securely authenticate.
2. **Create a Room:** Users can create a collaborative coding room.
3. **Invite Members:** Share an invitation link with other developers.
4. **Collaborate:** Multiple users can work together using the shared code editor.
5. **Communicate:** Discuss code through real-time room-based chat.
6. **Execute Code:** Run code within the platform.
7. **AI Assistance:** Get AI-powered code explanations and optimization suggestions.

---

## 🌐 Deployment

| Component | Platform | Status |
|---|---|---|
| Frontend | Vercel | Deployed |
| Backend | Render | Deployed |
| Database | MongoDB Atlas | Hosted |
| Cloud Infrastructure | AWS | In Progress |

**Live Application:**

https://code-fusion-ai-beta.vercel.app/

**Backend:**

https://codefusion-ai.onrender.com/

---

## ⚙️ Environment Configuration

Configure the following environment variables according to your application setup.

### Frontend

Create a `.env` file:

```env
VITE_API_URL=your_backend_url
VITE_SOCKET_URL=your_backend_url
```

### Backend

Configure your MongoDB connection string, JWT secret, server port, and any AI or code-execution service credentials required by your backend.

**Important:** Never commit `.env` files, API keys, database credentials, or JWT secrets to GitHub.

---

## 🚀 Getting Started

### Prerequisites

- Node.js
- npm
- MongoDB Atlas account
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/glacxy/CodeFusion-AI.git
```

```bash
cd CodeFusion-AI
```

### 2. Install Dependencies

Install dependencies in the frontend and backend directories.

```bash
npm install
```

### 3. Configure Environment Variables

Create the required `.env` files and configure your API URLs, database connection, and authentication secrets.

### 4. Start the Application

Start the backend and frontend using their respective development scripts.

```bash
npm run dev
```

Refer to the individual package scripts if the frontend and backend use different startup commands.

---

## 🎯 Project Objectives

- Build a real-time collaborative development environment.
- Understand full-stack application architecture.
- Implement secure authentication and authorization.
- Develop real-time communication using WebSockets.
- Integrate AI capabilities into developer workflows.
- Deploy a full-stack application using cloud platforms.

---

## 🔮 Future Enhancements

- AWS-based cloud deployment.
- Enhanced collaborative editing.
- Advanced AI coding assistant capabilities.
- Improved room and user management.
- Enhanced execution infrastructure.
- Additional developer productivity features.

---

## 👨‍💻 Developer

**Glacxy N**

B.Tech – Computer Science and Business Systems

GitHub: https://github.com/glacxy

LinkedIn: https://www.linkedin.com/in/glacxy-n-991522328/

---

⭐ If you find CodeFusion AI interesting, consider starring the repository!
