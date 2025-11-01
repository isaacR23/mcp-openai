import { Application, Router } from "@oak/oak";

// Tool definition interface
interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (params: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

// Enhanced MCP Server class with actual tool support
class MockMCPServer {
  name: string;
  version: string;
  capabilities: object;
  private tools = new Map<string, Tool>();

  constructor(config: { name: string; version: string }, options: { capabilities: object }) {
    this.name = config.name;
    this.version = config.version;
    this.capabilities = options.capabilities;
  }

  // Register a new tool
  tool(name: string, description: string, inputSchema: Record<string, unknown>, handler: (params: Record<string, unknown>) => Promise<Record<string, unknown>>) {
    this.tools.set(name, {
      name,
      description,
      inputSchema,
      handler
    });
  }

  async handleRequest(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    const method = body.method;
    
    // Handle notifications (no id = no response expected per JSON-RPC 2.0 spec)
    if (body.id === undefined || body.id === null) {
      console.log(`[LINE 38][main.ts] Received notification: ${method} (no response sent)`);
      
      // Handle specific notifications
      switch (method) {
        case "notifications/initialized":
          console.log(`[LINE 42][main.ts] Client initialization confirmed`);
          break;
        default:
          console.log(`[LINE 45][main.ts] Unknown notification: ${method}`);
      }
      
      return null; // Notifications don't get responses
    }
    
    switch (method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: {
              tools: {},
              logging: {}
            },
            serverInfo: {
              name: this.name,
              version: this.version
            }
          }
        };
      }

      case "tools/list": {
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            tools: Array.from(this.tools.values()).map(tool => ({
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema
            }))
          }
        };
      }

      case "tools/call": {
        const params = body.params as Record<string, unknown> | undefined;
        const toolName = params?.name as string | undefined;
        
        if (!toolName) {
          const availableKeys = params ? Object.keys(params).join(', ') : 'none';
          return {
            jsonrpc: "2.0",
            id: body.id,
            error: {
              code: -32602,
              message: `Tool name is required. Received params keys: ${availableKeys}`,
              data: params
            }
          };
        }
        
        const tool = this.tools.get(toolName);
        
        if (!tool) {
          return {
            jsonrpc: "2.0",
            id: body.id,
            error: {
              code: -32601,
              message: `Tool '${toolName}' not found`
            }
          };
        }

        try {
          const args = (params?.arguments as Record<string, unknown>) || {};
          const result = await tool.handler(args);
          return {
            jsonrpc: "2.0",
            id: body.id,
            result
          };
        } catch (err) {
          return {
            jsonrpc: "2.0",
            id: body.id,
            error: {
              code: -32603,
              message: `Tool execution failed: ${err instanceof Error ? err.message : String(err)}`
            }
          };
        }
      }

      default: {
        return {
          jsonrpc: "2.0",
          id: body.id || 1,
          result: {
            message: "Mock MCP response",
            method: body.method,
            timestamp: new Date().toISOString()
          }
        };
      }
    }
  }
}

// Generate secure session ID
async function generateSecureId(): Promise<string> {
  const { randomUUID } = await import("node:crypto");
  return randomUUID();
}

// Store sessions (in-memory for this mock)
const sessions = new Map<string, { initialized: boolean; timestamp: number }>();

// Create MCP server instance
const mcpServer = new MockMCPServer({
  name: "weather-tools-server",
  version: "1.0.0"
}, {
  capabilities: {
    tools: {}
  }
});

// 🎯 REGISTER ACTUAL TOOLS/FUNCTIONS HERE

// Weather tool
mcpServer.tool(
  "get-weather",
  "Get current weather for a location",
  {
    type: "object",
    properties: {
      location: {
        type: "string",
        description: "City name, zip code, or coordinates (lat,lon)"
      }
    },
    required: ["location"]
  },
  ({ location }) => {
    // Mock weather data - in real implementation you'd call an API
    const mockWeather = {
      location,
      temperature: Math.floor(Math.random() * 40) + 50, // 50-90°F
      condition: ["sunny", "cloudy", "rainy", "snowy"][Math.floor(Math.random() * 4)],
      humidity: Math.floor(Math.random() * 40) + 40, // 40-80%
      windSpeed: Math.floor(Math.random() * 20) + 5 // 5-25 mph
    };

    return Promise.resolve({
      content: [{
        type: "text",
        text: `Weather for ${location}:
Temperature: ${mockWeather.temperature}°F
Condition: ${mockWeather.condition}
Humidity: ${mockWeather.humidity}%
Wind Speed: ${mockWeather.windSpeed} mph`
      }]
    });
  }
);

// Calculator tool
mcpServer.tool(
  "calculate",
  "Perform mathematical calculations",
  {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "Mathematical expression to evaluate (e.g., '2 + 2', '10 * 5')"
      }
    },
    required: ["expression"]
  },
  ({ expression }) => {
    try {
      // Simple math evaluation (in production, use a proper math parser)
      const sanitized = (expression as string).replace(/[^0-9+\-*/().\s]/g, '');
      const result = Function(`"use strict"; return (${sanitized})`)();
      
      return Promise.resolve({
        content: [{
          type: "text",
          text: `${expression} = ${result}`
        }]
      });
    } catch (_err) {
      return Promise.resolve({
        content: [{
          type: "text",
          text: `Error: Invalid mathematical expression '${expression}'`
        }]
      });
    }
  }
);

// Time tool
mcpServer.tool(
  "get-time",
  "Get current time in different formats",
  {
    type: "object",
    properties: {
      timezone: {
        type: "string",
        description: "Timezone (optional, defaults to UTC)"
      },
      format: {
        type: "string",
        description: "Format: 'iso', 'human', or 'unix' (optional, defaults to 'human')"
      }
    }
  },
  ({ timezone = "UTC", format = "human" }) => {
    const now = new Date();
    let timeString;
    const tz = timezone as string;
    const fmt = format as string;

    switch (fmt) {
      case "iso":
        timeString = now.toISOString();
        break;
      case "unix":
        timeString = Math.floor(now.getTime() / 1000).toString();
        break;
      default:
        timeString = now.toLocaleString("en-US", { 
          timeZone: tz === "UTC" ? "UTC" : tz 
        });
    }

    return Promise.resolve({
      content: [{
        type: "text",
        text: `Current time (${tz}, ${fmt}): ${timeString}`
      }]
    });
  }
);

// Random number generator tool
mcpServer.tool(
  "random-number",
  "Generate a random number within a range",
  {
    type: "object",
    properties: {
      min: {
        type: "number",
        description: "Minimum value (default: 1)"
      },
      max: {
        type: "number", 
        description: "Maximum value (default: 100)"
      }
    }
  },
  ({ min = 1, max = 100 }) => {
    const minVal = min as number;
    const maxVal = max as number;
    const randomNum = Math.floor(Math.random() * (maxVal - minVal + 1)) + minVal;
    
    return Promise.resolve({
      content: [{
        type: "text",
        text: `Random number between ${minVal} and ${maxVal}: ${randomNum}`
      }]
    });
  }
);

// Create SSE Response
function createSSEResponse(data: Record<string, unknown>, sessionId?: string | null): Response {
  const stream = new ReadableStream({
    start(controller) {
      // Send initial data
      const sseData = `data: ${JSON.stringify(data)}\n\n`;
      controller.enqueue(new TextEncoder().encode(sseData));
      
      // Send periodic heartbeat (for demonstration)
      const interval = setInterval(() => {
        const heartbeat = `data: ${JSON.stringify({ type: "heartbeat", timestamp: Date.now() })}\n\n`;
        try {
          controller.enqueue(new TextEncoder().encode(heartbeat));
        } catch {
          clearInterval(interval);
        }
      }, 5000);
      
      // Clean up after 30 seconds (for demonstration)
      setTimeout(() => {
        clearInterval(interval);
        controller.close();
      }, 30000);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
      ...(sessionId && { "Mcp-Session-Id": sessionId }),
    },
  });
}

// Oak Application Setup
const app = new Application();
const router = new Router();

// CORS Middleware - Must be added before routes
app.use(async (context, next) => {
  context.response.headers.set("Access-Control-Allow-Origin", "*");
  context.response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  context.response.headers.set("Access-Control-Allow-Headers", "Content-Type, Mcp-Session-Id");
  
  // Handle OPTIONS preflight requests
  if (context.request.method === "OPTIONS") {
    context.response.status = 204;
    return;
  }
  
  await next();
});

// Debug Logging Middleware
app.use(async (context, next) => {
  const method = context.request.method;
  const path = context.request.url.pathname;
  
  if (path === "/mcp" && method === "POST") {
    try {
      const body = await context.request.body.json();
      console.log(`[LINE 365][main.ts] Incoming ${method} ${path}`);
      console.log(`[LINE 366][main.ts] Request body:`, JSON.stringify(body, null, 2));
      console.log(`[LINE 367][main.ts] Headers:`, JSON.stringify(Object.fromEntries(context.request.headers.entries())));
      
      // Store the parsed body for the route handler
      (context.state as Record<string, unknown>).parsedBody = body;
    } catch (e) {
      console.log(`[LINE 371][main.ts] Error parsing request: ${e}`);
    }
  }
  
  await next();
  
  if (path === "/mcp") {
    console.log(`[LINE 377][main.ts] Response status: ${context.response.status}`);
    if (context.response.body) {
      console.log(`[LINE 378][main.ts] Response body:`, typeof context.response.body === 'object' ? JSON.stringify(context.response.body, null, 2) : context.response.body);
    }
  }
});

// MCP POST endpoint handler
router.post("/mcp", async (context) => {
  try {
    // Use cached parsed body from logging middleware, or parse if not available
    const body = ((context.state as Record<string, unknown>).parsedBody || await context.request.body.json()) as Record<string, unknown>;
    
    // Handle initialization with session management
    if (body.method === "initialize") {
      const sessionId = await generateSecureId();
      sessions.set(sessionId, { initialized: true, timestamp: Date.now() });
      
      const response = await mcpServer.handleRequest(body);
      
      // Check if response is null (notification)
      if (response === null) {
        context.response.status = 204; // No Content
        return;
      }
      
      context.response.status = 200;
      context.response.headers.set("Content-Type", "application/json");
      context.response.headers.set("Mcp-Session-Id", sessionId);
      context.response.body = response;
      return;
    }
    
    // Check for existing session (optional for debugging)
    const sessionId = context.request.headers.get("Mcp-Session-Id");
    // Temporarily allow requests without valid sessions for debugging
    if (sessionId && !sessions.has(sessionId)) {
      console.log(`[LINE 424][main.ts] Warning: Invalid session ID received: ${sessionId}`);
      // Don't reject - allow through for debugging
      // context.response.status = 401;
      // context.response.body = "Invalid session";
      // return;
    }
    
    // Handle regular JSON-RPC request
    const response = await mcpServer.handleRequest(body);
    
    // Check if response is null (notification - no response needed)
    if (response === null) {
      context.response.status = 204; // No Content
      return;
    }
    
    // Determine if streaming is needed (mock logic)
    const params = body.params as Record<string, unknown> | undefined;
    const needsStreaming = body.method === "stream" || params?.stream === true;
    
    if (needsStreaming) {
      const sseResponse = createSSEResponse(response, sessionId);
      context.response.status = 200;
      context.response.body = sseResponse.body;
      context.response.headers.set("Content-Type", "text/event-stream");
      context.response.headers.set("Cache-Control", "no-cache");
      context.response.headers.set("Connection", "keep-alive");
      context.response.headers.set("Access-Control-Allow-Origin", "*");
      if (sessionId) {
        context.response.headers.set("Mcp-Session-Id", sessionId);
      }
    } else {
      context.response.status = 200;
      context.response.headers.set("Content-Type", "application/json");
      if (sessionId) {
        context.response.headers.set("Mcp-Session-Id", sessionId);
      }
      context.response.body = response;
    }
  } catch (_err) {
    context.response.status = 400;
    context.response.body = "Invalid JSON";
  }
});

// MCP OPTIONS endpoint handler (CORS preflight)
router.options("/mcp", (context) => {
  context.response.status = 204;
});

// MCP GET endpoint handler (SSE)
router.get("/mcp", (context) => {
  // Server-Sent Events endpoint for server-initiated streams
  const sessionId = context.request.headers.get("Mcp-Session-Id");
  
  if (sessionId && !sessions.has(sessionId)) {
    context.response.status = 401;
    context.response.body = "Invalid session";
    return;
  }
  
  const sseResponse = createSSEResponse({ type: "connection", message: "SSE stream connected" }, sessionId);
  context.response.status = 200;
  context.response.body = sseResponse.body;
  context.response.headers.set("Content-Type", "text/event-stream");
  context.response.headers.set("Cache-Control", "no-cache");
  context.response.headers.set("Connection", "keep-alive");
  context.response.headers.set("Access-Control-Allow-Origin", "*");
  if (sessionId) {
    context.response.headers.set("Mcp-Session-Id", sessionId);
  }
});

// Health check endpoint
router.get("/health", (context) => {
  context.response.status = 200;
  context.response.headers.set("Content-Type", "application/json");
  context.response.body = {
    status: "healthy",
    timestamp: new Date().toISOString(),
    server: "weather-tools-server",
    tools: 4,
    endpoints: {
      mcp: "/mcp",
      health: "/health",
      info: "/"
    }
  };
});

// Default route - Server info
router.get("/", (context) => {
  context.response.status = 200;
  context.response.headers.set("Content-Type", "application/json");
  context.response.body = {
    name: "weather-tools-server",
    version: "1.0.0",
    description: "MCP server with weather, calculator, time, and random number tools",
    mcpEndpoint: "/mcp",
    protocolVersion: "2024-11-05",
    capabilities: ["tools"],
    tools: ["get-weather", "calculate", "get-time", "random-number"]
  };
});

app.use(router.routes());
app.use(router.allowedMethods());

const PORT = 3000;

console.log(`[LINE 397][main.ts] 🚀 MCP Server running on http://localhost:${PORT}`);

await app.listen({ port: PORT });
