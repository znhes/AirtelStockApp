import { createClient } from '@supabase/supabase-js';

// Service-role client — never exposed to the browser
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Anon client — used only to verify the caller's JWT
const supabaseAnon = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

export async function handler(event) {
  // -------------------------------------------------------------------------
  // 1. Extract and verify caller JWT
  // -------------------------------------------------------------------------
  const authHeader = event.headers.authorization || event.headers.Authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();

  if (!token) {
    return {
      statusCode: 401,
      body: JSON.stringify({ error: 'Unauthorized: missing token' })
    };
  }

  const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token);
  if (authError || !user) {
    return {
      statusCode: 401,
      body: JSON.stringify({ error: 'Unauthorized: invalid token' })
    };
  }

  // -------------------------------------------------------------------------
  // 2. Enforce Admin role
  // -------------------------------------------------------------------------
  if (user.user_metadata?.role !== 'Admin') {
    return {
      statusCode: 403,
      body: JSON.stringify({ error: 'Forbidden: Admin role required' })
    };
  }

  // -------------------------------------------------------------------------
  // 3. Parse request body
  // -------------------------------------------------------------------------
  let action, payload;
  try {
    ({ action, payload } = JSON.parse(event.body));
  } catch {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid request body' })
    };
  }

  // -------------------------------------------------------------------------
  // 4. Dispatch action
  // -------------------------------------------------------------------------
  if (action === 'create') {
    return await handleCreate(payload);
  } else if (action === 'update') {
    return await handleUpdate(payload);
  } else if (action === 'delete') {
    return await handleDelete(payload);
  } else {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: `Unknown action: ${action}` })
    };
  }
}

// ---------------------------------------------------------------------------
// create: create Auth user + profiles row
// ---------------------------------------------------------------------------
async function handleCreate({ email, password, displayName, role }) {
  if (!email || !password || !displayName || !role) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'email, password, displayName, and role are required' })
    };
  }

  // Create the Auth user
  const { data: authData, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    user_metadata: { role, display_name: displayName },
    email_confirm: true
  });

  if (createError) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: createError.message })
    };
  }

  const authUser = authData.user;

  // Insert the profiles row
  const { error: profileError } = await supabaseAdmin
    .from('profiles')
    .insert({ id: authUser.id, display_name: displayName, role });

  if (profileError) {
    // Rollback: delete the auth user so we don't have orphaned auth records
    await supabaseAdmin.auth.admin.deleteUser(authUser.id);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: `Profile insert failed: ${profileError.message}` })
    };
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ user: { id: authUser.id, name: displayName, role, email } })
  };
}

// ---------------------------------------------------------------------------
// update: update Auth metadata + profiles row
// ---------------------------------------------------------------------------
async function handleUpdate({ id, displayName, role }) {
  if (!id || !displayName || !role) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'id, displayName, and role are required' })
    };
  }

  const { error: authUpdateError } = await supabaseAdmin.auth.admin.updateUserById(id, {
    user_metadata: { role, display_name: displayName }
  });

  if (authUpdateError) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: authUpdateError.message })
    };
  }

  const { error: profileUpdateError } = await supabaseAdmin
    .from('profiles')
    .update({ display_name: displayName, role })
    .eq('id', id);

  if (profileUpdateError) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: profileUpdateError.message })
    };
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ user: { id, name: displayName, role } })
  };
}

// ---------------------------------------------------------------------------
// delete: delete Auth user + profiles row
// ---------------------------------------------------------------------------
async function handleDelete({ id }) {
  if (!id) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'id is required' })
    };
  }

  // Delete profile row first (FK cascade would handle it, but be explicit)
  const { error: profileDeleteError } = await supabaseAdmin
    .from('profiles')
    .delete()
    .eq('id', id);

  if (profileDeleteError) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: profileDeleteError.message })
    };
  }

  const { error: authDeleteError } = await supabaseAdmin.auth.admin.deleteUser(id);

  if (authDeleteError) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: authDeleteError.message })
    };
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ success: true })
  };
}
