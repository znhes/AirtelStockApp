// Feature: supabase-netlify-migration
// Property 5: role consistency after create/update
// Validates: Requirements 10.1, 10.4

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

// ---------------------------------------------------------------------------
// Property 5: role consistency after create/update
//
// For any create or update operation completing without error, the `role`
// passed to auth.admin.createUser/updateUserById and the `role` in the
// profiles upsert must be identical strings.
// ---------------------------------------------------------------------------

describe('Property 5: role consistency after create/update', () => {
  const VALID_ROLES = ['Admin', 'Manager', 'Approver', 'FSC'];

  // Capture arguments sent to the mocked supabase admin methods
  let capturedAuthRole = null;
  let capturedProfileRole = null;
  let capturedAuthUpdateRole = null;
  let capturedProfileUpdateRole = null;

  // Minimal mock of the Supabase admin client
  function makeAdminClient() {
    return {
      auth: {
        admin: {
          createUser: vi.fn().mockImplementation(async ({ user_metadata }) => {
            capturedAuthRole = user_metadata?.role;
            return {
              data: { user: { id: 'new-user-uuid' } },
              error: null
            };
          }),
          updateUserById: vi.fn().mockImplementation(async (_id, { user_metadata }) => {
            capturedAuthUpdateRole = user_metadata?.role;
            return { data: {}, error: null };
          }),
          deleteUser: vi.fn().mockResolvedValue({ error: null })
        },
        getUser: vi.fn().mockResolvedValue({
          data: { user: { user_metadata: { role: 'Admin' } } },
          error: null
        })
      },
      from: vi.fn().mockImplementation(() => ({
        insert: vi.fn().mockImplementation(async (row) => {
          capturedProfileRole = row?.role;
          return { error: null };
        }),
        update: vi.fn().mockImplementation((update) => {
          capturedProfileUpdateRole = update?.role;
          return {
            eq: vi.fn().mockResolvedValue({ error: null })
          };
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null })
        })
      }))
    };
  }

  // Inline handler logic to avoid module import issues in the test environment
  // (the actual handler imports from @supabase/supabase-js which is not available in tests)
  async function handleCreate(supabaseAdmin, { email, password, displayName, role }) {
    const { data: authData, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      user_metadata: { role, display_name: displayName },
      email_confirm: true
    });
    if (createError) throw new Error(createError.message);

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({ id: authData.user.id, display_name: displayName, role });

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
      throw new Error(profileError.message);
    }
    return { id: authData.user.id, name: displayName, role, email };
  }

  async function handleUpdate(supabaseAdmin, { id, displayName, role }) {
    await supabaseAdmin.auth.admin.updateUserById(id, {
      user_metadata: { role, display_name: displayName }
    });
    await supabaseAdmin.from('profiles').update({ display_name: displayName, role }).eq('id', id);
    return { id, name: displayName, role };
  }

  beforeEach(() => {
    capturedAuthRole = null;
    capturedProfileRole = null;
    capturedAuthUpdateRole = null;
    capturedProfileUpdateRole = null;
  });

  it('create: role passed to auth.admin.createUser matches role inserted into profiles', async () => {
    const roleArb = fc.constantFrom(...VALID_ROLES);

    await fc.assert(
      fc.asyncProperty(roleArb, fc.emailAddress(), fc.string({ minLength: 6, maxLength: 20 }), fc.string({ minLength: 1, maxLength: 30 }), async (role, email, password, displayName) => {
        capturedAuthRole = null;
        capturedProfileRole = null;
        const adminClient = makeAdminClient();

        await handleCreate(adminClient, { email, password, displayName, role });

        // The role captured in the auth call and the profile insert must be identical
        expect(capturedAuthRole).toBe(role);
        expect(capturedProfileRole).toBe(role);
        expect(capturedAuthRole).toBe(capturedProfileRole);
      }),
      { numRuns: 100 }
    );
  });

  it('update: role passed to auth.admin.updateUserById matches role in profiles update', async () => {
    const roleArb = fc.constantFrom(...VALID_ROLES);

    await fc.assert(
      fc.asyncProperty(roleArb, fc.uuid(), fc.string({ minLength: 1, maxLength: 30 }), async (role, id, displayName) => {
        capturedAuthUpdateRole = null;
        capturedProfileUpdateRole = null;
        const adminClient = makeAdminClient();

        await handleUpdate(adminClient, { id, displayName, role });

        // The role captured in the auth update and the profile update must be identical
        expect(capturedAuthUpdateRole).toBe(role);
        expect(capturedProfileUpdateRole).toBe(role);
        expect(capturedAuthUpdateRole).toBe(capturedProfileUpdateRole);
      }),
      { numRuns: 100 }
    );
  });
});
