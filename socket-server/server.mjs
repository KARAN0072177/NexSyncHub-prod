import crypto from "crypto";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: [
            "http://localhost:3000",
            process.env.CLIENT_URL
        ],
        credentials: true
    }
});

// 🔥 Workspace presence store
const workspacePresence = new Map();

// ✅ SOCKET CONNECTION
io.on("connection", (socket) => {

    console.log("Connected:", socket.id);

    // 🔥 Join / leave chat channel
    socket.on("join_channel", (channelId) => {
        if (channelId) {
            socket.join(channelId);
        }
    });

    socket.on("leave_channel", (channelId) => {
        if (channelId) {
            socket.leave(channelId);
        }
    });

    // 🔥 Workspace presence
    socket.on(
        "join_workspace_presence",
        ({ workspaceId, userId }) => {

            // Join workspace room
            socket.join(workspaceId);

            // Create workspace map if missing
            if (!workspacePresence.has(workspaceId)) {
                workspacePresence.set(
                    workspaceId,
                    new Map()
                );
            }

            const workspaceUsers =
                workspacePresence.get(workspaceId);

            // Store user socket
            workspaceUsers.set(userId, socket.id);

            // Save metadata for disconnect cleanup
            socket.data.workspaceId = workspaceId;
            socket.data.userId = userId;

            // Emit updated online users
            io.to(workspaceId).emit(
                "workspace_online_users",
                Array.from(workspaceUsers.keys())
            );

            console.log(
                `User ${userId} joined workspace ${workspaceId}`
            );
        }
    );

    // 🔥 Typing start
    socket.on(
        "typing_start",
        ({ channelId, user }) => {

            socket.to(channelId).emit(
                "user_typing",
                {
                    user,
                    channelId,
                }
            );

        }
    );

    // 🔥 Typing stop
    socket.on(
        "typing_stop",
        ({ channelId, user }) => {

            socket.to(channelId).emit(
                "user_stop_typing",
                {
                    user,
                    channelId,
                }
            );

        }
    );

    // 🔥 Admin realtime audits
    socket.on(
        "join_admin_global",
        () => {

            socket.join(
                "admin_global"
            );

        }
    );

    // 🔥 Disconnect
    socket.on("disconnect", () => {

        console.log("Disconnected:", socket.id);

        const workspaceId = socket.data.workspaceId;
        const userId = socket.data.userId;

        if (!workspaceId || !userId) return;

        const workspaceUsers =
            workspacePresence.get(workspaceId);

        if (!workspaceUsers) return;

        // Remove disconnected user
        workspaceUsers.delete(userId);

        // Remove workspace if empty
        if (workspaceUsers.size === 0) {
            workspacePresence.delete(workspaceId);
        }

        // Emit updated online users
        io.to(workspaceId).emit(
            "workspace_online_users",
            Array.from(workspaceUsers.keys())
        );

        console.log(
            `User ${userId} left workspace ${workspaceId}`
        );
    });

});


// ✅ HEALTH CHECK ENDPOINT - Useful for load balancers and monitoring

app.get("/health", (req, res) => {

    res.status(200).json({

        status: "ok",

        service: "socket-server",

        uptime: process.uptime(),

    });

});


function dispatchEmitPayload({ channelId, event, data, message }) {
    if (!channelId) return false;

    if (event) {
        io.to(channelId).emit(event, data);
    }

    if (message) {
        io.to(channelId).emit("receive_message", message);
    }

    return true;
}

function hasValidBatchEmitSecret(req) {
    const expected = process.env.SOCKET_EMIT_SECRET;
    if (!expected) return true;

    const provided = req.headers["x-emit-secret"];
    if (typeof provided !== "string") return false;

    const expectedBuf = Buffer.from(expected);
    const providedBuf = Buffer.from(provided);
    if (expectedBuf.length !== providedBuf.length) return false;

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// ✅ INTERNAL EMIT API
app.post("/emit", (req, res) => {
    const { channelId, event, data, message } = req.body;

    if (!dispatchEmitPayload({ channelId, event, data, message })) {
        return res.status(400).json({
            error: "channelId required"
        });
    }

    res.json({ success: true });
});

app.post("/emit-batch", (req, res) => {
    if (!hasValidBatchEmitSecret(req)) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const item of items) {
        if (item && typeof item === "object") {
            dispatchEmitPayload(item);
        }
    }

    res.json({ success: true });
});


const PORT = process.env.PORT || 4000;

server.listen(PORT, () => {
    console.log(
        `Socket server running on port ${PORT}`
    );
});