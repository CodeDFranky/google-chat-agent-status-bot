// ============================================================================
// GOOGLE CHAT BOT - AGENT STATUS TRACKER
// ============================================================================
// This script manages agent status updates and logging for a Google Chat bot
// integrated with Supabase database for persistent storage.
// ============================================================================

// ============================================================================
// EVENT HANDLERS - Entry points for Google Chat interactions
// ============================================================================

function onMessage(event) {
  return handleChatCommand(event, 1);
}

function onAddedToSpace(event) {
  return handleChatCommand(event, 1);
}

function onAppCommand(event) {
  let metadata = event.chat?.appCommandPayload?.appCommandMetadata;

  if (!metadata) {
    let user = event.user || event.chat?.user;
    return createMessage(user, "⚠️ Error: Command metadata missing.");
  }

  let commandId = parseInt(metadata.appCommandId);
  return handleChatCommand(event, commandId);
}

function onSpaceMember(event) {
  console.log("Space membership event:", event);
}

// ============================================================================
// CORE BUSINESS LOGIC - Status updates and command handling
// ============================================================================

function handleStatusUpdate(event) {
  // Extract user information from event
  let user = event.user || event.chat?.user;
  let name = user.displayName || user.name;
  let email = user.email;
  let newStatus = event.commonEventObject.parameters.newStatus;

  let debug = true;

  if (debug) {
    email = null;
    name = null;
  }

  // Validate required user information
  if (!email) {
    console.error(`[${new Date().toISOString()}] Missing email in event object:`, JSON.stringify(event, null, 2));
    return updateMessage(user, `⚠️ Error: Unable to retrieve your email address.\n\n*Please send a screenshot of this message to francor@simple.biz*\n\nExecution Time: ${new Date().toISOString()}`);
  }

  if (!name) {
    console.error(`[${new Date().toISOString()}] Missing display name in event object:`, JSON.stringify(event, null, 2));
    return updateMessage(user, `⚠️ Error: Unable to retrieve your display name.\n\n*Please send a screenshot of this message to francor@simple.biz*\n\nExecution Time: ${new Date().toISOString()}`);
  }

  // Get Supabase configuration
  let SB_URL = getSupaBaseProperty('SUPABASE_URL');
  let headers = getSupabaseHeaders();

  // Search for existing agent by email
  let searchUrl = `${SB_URL}/rest/v1/agents?agent_email=eq.${email}&select=id`;
  let searchResponse = UrlFetchApp.fetch(searchUrl, { "headers": headers, "muteHttpExceptions": true });

  if (searchResponse.getResponseCode() !== 200) {
    console.error(`Database connection failed. Response code: ${searchResponse.getResponseCode()}`);
    return updateMessage(user, "⚠️ Connection Error: Could not reach database.");
  }

  let results = JSON.parse(searchResponse.getContentText());
  let agentRowId;

  try {
    if (results.length > 0) {
      // Update existing agent
      agentRowId = results[0].id;
      console.log(`Updating status for existing agent: ${email} (id: ${agentRowId})`);
      
      UrlFetchApp.fetch(`${SB_URL}/rest/v1/agents?id=eq.${agentRowId}`, {
        "method": "patch",
        "headers": headers,
        "payload": JSON.stringify({ "agent_status": newStatus })
      });
    } else {
      // Create new agent record
      console.log(`Creating new agent record for: ${email} (${name})`);
      
      let insertOptions = {
        "method": "post",
        "headers": { ...headers, "Prefer": "return=representation" },
        "payload": JSON.stringify({ 
          "agent_name": name, 
          "agent_email": email, 
          "agent_status": newStatus 
        })
      };
      
      let insertResponse = UrlFetchApp.fetch(`${SB_URL}/rest/v1/agents`, insertOptions);
      let newAgent = JSON.parse(insertResponse.getContentText());
      agentRowId = newAgent[0].id;
      
      console.log(`New agent created successfully with id: ${agentRowId}`);
    }
  } catch (e) {
    console.error(`Database operation failed: ${e.message}`, e.stack);
    return updateMessage(user, "❌ Database Error: Failed to update agent profile.");
  }

  // Log the status change to status_updates table
  let logPayload = { 
    "agent_id": agentRowId, 
    "status": newStatus, 
    "logged_at": new Date().toISOString() 
  };
  
  let logResponse = UrlFetchApp.fetch(`${SB_URL}/rest/v1/status_updates`, {
    "method": "post",
    "headers": headers,
    "payload": JSON.stringify(logPayload),
    "muteHttpExceptions": true
  });

  if (logResponse.getResponseCode() > 201) {
    console.error(`Failed to log status update. Response: ${logResponse.getContentText()}`);
    return updateMessage(user, "❌ Log Error: Status updated, but history could not be saved.");
  }

  // Generate and return updated dashboard
  let dashboardAction = handleChatCommand(event, 2);
  let dashboardData = dashboardAction.hostAppDataAction.chatDataAction.createMessageAction.message;

  return updateMessage(user, null, dashboardData);
}

function handleChatCommand(event = null, id) {
  let user = event.user || event.chat?.user;
  let userEmail = user.email;

  switch (id) {
    case 1: // Help Command
      console.log("Command: /help");
      return createMessage(user, "use /status to change your status");

    case 2: // Status Dashboard Command
      console.log("Command: /status");

      let SB_URL = getSupaBaseProperty('SUPABASE_URL');
      let headers = getSupabaseHeaders();

      // Fetch current agent status
      let agentUrl = `${SB_URL}/rest/v1/agents?agent_email=eq.${userEmail}&select=agent_status`;
      let response = UrlFetchApp.fetch(agentUrl, { "headers": headers });
      let data = JSON.parse(response.getContentText());

      let currentStatus = (data.length > 0) ? data[0].agent_status : "Not Initiated";

      // Build status buttons with current status highlighted
      let activeButtons = statuses.map(status => {
        let isCurrent = (status.label.toLowerCase() === currentStatus.toLowerCase());

        let button = {
          text: status.label,
          icon: {
            materialIcon: { name: status.icon }
          },
          color: isCurrent ? hexToGoogleColor("#bdc3c7") : hexToGoogleColor(status.color)
        };

        if (isCurrent) {
          // Disable current status button
          button.onClick = {
            action: {
              function: "doNothing"
            }
          };
        } else {
          // Enable status change for other buttons
          button.onClick = {
            action: {
              function: "handleStatusUpdate",
              parameters: [{ key: "newStatus", value: status.label }]
            }
          };
        }

        return button;
      });

      // Create status dashboard card
      let statusCard = {
        cardsV2: [{
          cardId: "statusCard",
          card: {
            header: {
              title: "Shift Dashboard",
              subtitle: "Real-time Status Tracking"
            },
            sections: [
              {
                widgets: [
                  {
                    decoratedText: {
                      topLabel: "Your Current Status",
                      text: `<b>${currentStatus.toUpperCase()}</b>`
                    }
                  }
                ]
              },
              {
                header: "Update your activity",
                widgets: [{
                  buttonList: { buttons: activeButtons }
                }]
              }
            ]
          }
        }]
      };

      return createMessage(user, null, statusCard);

    case 3: // Logs Command (Admin only)
      console.log("Command: /logs");

      // Define admin users
      let admins = [
        "jackie@simple.biz",
        "francor@simple.biz"
        // "cobb@simple.biz"
      ];

      // Check admin permissions
      if (!admins.includes(userEmail)) {
        return createMessage(user, "⚠️ Permission Denied: You do not have access to view agent logs.");
      }

      let logsCard = createLogRequestCard();
      return createMessage(user, null, logsCard);

    default:
      return createMessage(user, "Command not recognized. Try /help.");
  }
}

function handleLogSubmission(event) {
  let formInputs = event.commonEventObject.formInputs;

  // Extract form data
  let agentId = formInputs.selected_agent_id.stringInputs.value[0];
  let startDateMs = formInputs.start_date.dateInput.msSinceEpoch;
  let endDateMs = formInputs.end_date.dateInput.msSinceEpoch;

  console.log("Requesting logs for agent: ", agentId);

  // Set date range boundaries
  let start = new Date(startDateMs);
  start.setUTCHours(0, 0, 0, 0);

  let end = new Date(endDateMs);
  end.setUTCHours(23, 59, 59, 999);

  let startIso = encodeURIComponent(start.toISOString());
  let endIso = encodeURIComponent(end.toISOString());

  // Query status updates for the agent within date range
  let SB_URL = getSupaBaseProperty('SUPABASE_URL');
  let headers = getSupabaseHeaders();

  let queryUrl = `${SB_URL}/rest/v1/status_updates?select=*,agents(agent_name)&agent_id=eq.${agentId}&logged_at=gte.${startIso}&logged_at=lte.${endIso}&order=logged_at.asc`;

  let response = UrlFetchApp.fetch(queryUrl, { "headers": headers, "muteHttpExceptions": true });
  let logs = JSON.parse(response.getContentText());

  // Extract agent name from results
  let agentName = (logs.length > 0 && logs[0].agents) ? logs[0].agents.agent_name : "Agent";

  // Format log results
  let resultText = logs.length > 0
    ? logs.map(log => `• *${new Date(log.logged_at).toLocaleString()}*: ${log.status}`).join("\n")
    : "No logs found for this period.";

  // Format display dates
  let displayStart = `${start.getUTCMonth() + 1}/${start.getUTCDate()}/${start.getUTCFullYear()}`;
  let displayEnd = `${end.getUTCMonth() + 1}/${end.getUTCDate()}/${end.getUTCFullYear()}`;

  let user = event.user || event.chat?.user;

  return updateMessage(user, `📊 *Log Results for ${agentName}*\n📅 *Period:* ${displayStart} — ${displayEnd}\n\n${resultText}`);
}

// ============================================================================
// UI COMPONENTS - Card and message builders
// ============================================================================

function createLogRequestCard() {
  let SB_URL = getSupaBaseProperty('SUPABASE_URL');
  let headers = getSupabaseHeaders();

  // Fetch all agents from database
  let agentUrl = `${SB_URL}/rest/v1/agents?select=*&order=agent_name.asc`;
  let agents = JSON.parse(UrlFetchApp.fetch(agentUrl, { "headers": headers }).getContentText());

  // Build dropdown options from agents
  let agentOptions = agents.map(agent => ({
    text: agent.agent_name || agent.agent_email || "Unknown Agent",
    value: agent.id,
    selected: false
  }));

  return {
    cardsV2: [{
      cardId: "logRequestCard",
      card: {
        header: { title: "Agent Log Report", subtitle: "Select agent and date range" },
        sections: [{
          widgets: [
            {
              selectionInput: {
                name: "selected_agent_id",
                label: "Select Agent",
                type: "DROPDOWN",
                items: agentOptions
              }
            },
            {
              dateTimePicker: {
                name: "start_date",
                label: "Start Date",
                type: "DATE_ONLY",
              }
            },
            {
              dateTimePicker: {
                name: "end_date",
                label: "End Date",
                type: "DATE_ONLY",
              }
            },
            {
              buttonList: {
                buttons: [{
                  text: "Generate Report",
                  onClick: {
                    action: {
                      function: "handleLogSubmission"
                    }
                  }
                }]
              }
            }
          ]
        }]
      }
    }]
  };
}

function createMessage(user, text = null, card = null) {
  let messagePayload = {
    privateMessageViewer: user
  };

  if (text) {
    messagePayload.text = text;
  }
  if (card) {
    messagePayload.cardsV2 = card.cardsV2;
  }

  return {
    hostAppDataAction: {
      chatDataAction: {
        createMessageAction: {
          message: messagePayload
        }
      }
    }
  };
}

function updateMessage(user, text = null, card = null) {
  let messagePayload = {
    privateMessageViewer: user
  };

  if (text) {
    messagePayload.text = text;
  }
  if (card) {
    messagePayload.cardsV2 = card.cardsV2;
  }

  return {
    hostAppDataAction: {
      chatDataAction: {
        updateMessageAction: {
          message: messagePayload
        }
      }
    }
  };
}

let statuses = [
  { label: "login", icon: "login", color: "#2ecc71" },
  { label: "online", icon: "headphones", color: "#2ecc71" },
  { label: "quick bio break", icon: "wc", color: "#f1c40f" },
  { label: "lunch", icon: "fork_spoon", color: "#e67e22" },
  { label: "break", icon: "coffee", color: "#3498db" },
  { label: "net outage", icon: "wifi_off", color: "#e74c3c" },
  { label: "power outage", icon: "power_off", color: "#e74c3c" },
  { label: "logout", icon: "logout", color: "#e74c3c" }
];

function getSupaBaseProperty(property) {
  let scriptProperties = PropertiesService.getScriptProperties();
  return scriptProperties.getProperty(property);
}

function getSupabaseHeaders() {
  let SB_KEY = getSupaBaseProperty('SUPABASE_KEY');

  return {
    "apikey": SB_KEY,
    "Authorization": "Bearer " + SB_KEY,
    "Content-Type": "application/json"
  };
}

function hexToGoogleColor(hex) {
  let r = parseInt(hex.slice(1, 3), 16) / 255;
  let g = parseInt(hex.slice(3, 5), 16) / 255;
  let b = parseInt(hex.slice(5, 7), 16) / 255;
  return { "red": r, "green": g, "blue": b, "alpha": 1 };
}

function doNothing() { }
