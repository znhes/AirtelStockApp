<template>
  <section class="view-grid">
    <section v-if="mode === 'list'" class="panel wide">
      <div class="section-head">
        <div>
          <h2>User Management</h2>
          <p>Add FSC, Approver, and Manager users for the workflow.</p>
        </div>
        <button class="primary-action inline" type="button" @click="createUser">Create User</button>
      </div>

      <p v-if="ledger.error.value" class="error-text">{{ ledger.error.value }}</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in ledger.state.users" :key="user.id">
              <td>{{ user.name }}</td>
              <td>{{ user.role }}</td>
              <td class="row-actions">
                <button type="button" @click="editUser(user)">Edit</button>
                <button type="button" @click="removeUser(user.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <form v-else class="panel form-panel wide" @submit.prevent="saveUser">
      <div class="section-head">
        <div>
          <h2>{{ editingId ? 'Edit User' : 'Create User' }}</h2>
          <p>Choose the role that controls which sections the user can access.</p>
        </div>
        <button type="button" class="secondary-action" @click="backToList">Back To List</button>
      </div>

      <div class="form-grid">
        <label>
          Name
          <input v-model.trim="form.name" type="text" required />
        </label>
        <!-- Email: editable on create, read-only on edit -->
        <label v-if="!editingId">
          Email
          <input v-model.trim="form.email" type="email" required autocomplete="email" />
        </label>
        <label v-else>
          Email
          <input :value="form.email" type="email" disabled readonly />
        </label>
        <label v-if="!editingId">
          Password
          <input v-model="form.password" type="password" required autocomplete="new-password" />
        </label>
        <label>
          Role
          <select v-model="form.role" required>
            <option value="FSC">FSC</option>
            <option value="Approver">Approver</option>
            <option value="Manager">Manager</option>
          </select>
        </label>
      </div>

      <p v-if="error" class="error-text">{{ error }}</p>
      <button class="primary-action" type="submit" :disabled="isLoading">
        {{ isLoading ? 'Saving…' : (editingId ? 'Update User' : 'Save User') }}
      </button>
    </form>
  </section>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useLedger } from '../composables/useLedger';

const ledger = useLedger();
const mode = ref('list');
const editingId = ref('');
const error = ref('');
const isLoading = ref(false);
const form = reactive({ name: '', email: '', password: '', role: 'FSC' });

function createUser() {
  editingId.value = '';
  error.value = '';
  Object.assign(form, { name: '', email: '', password: '', role: 'FSC' });
  mode.value = 'form';
}

function editUser(user) {
  editingId.value = user.id;
  error.value = '';
  Object.assign(form, { name: user.name, email: user.email || '', password: '', role: user.role });
  mode.value = 'form';
}

async function saveUser() {
  isLoading.value = true;
  error.value = '';
  try {
    const msg = await ledger.saveUser(form, editingId.value);
    if (msg) {
      error.value = msg;
    } else {
      backToList();
    }
  } finally {
    isLoading.value = false;
  }
}

async function removeUser(id) {
  if (!window.confirm('Delete this user?')) return;
  isLoading.value = true;
  error.value = '';
  try {
    const msg = await ledger.deleteUser(id);
    if (msg) error.value = msg;
  } finally {
    isLoading.value = false;
  }
}

function backToList() {
  mode.value = 'list';
  editingId.value = '';
  error.value = '';
}
</script>
