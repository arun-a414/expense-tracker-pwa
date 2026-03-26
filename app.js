// IndexedDB Setup
const DB_NAME = 'ExpenseTrackerDB';
const STORE_NAME = 'expenses';
let db;

// Initialize IndexedDB
function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };

        request.onupgradeneeded = (event) => {
            const store = event.target.result.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
            store.createIndex('date', 'date', { unique: false });
            store.createIndex('category', 'category', { unique: false });
        };
    });
}

// Database Operations
function addExpense(expense) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.add({
            ...expense,
            timestamp: new Date()
        });

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

function getAllExpenses() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result.reverse());
    });
}

function deleteExpense(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve();
    });
}

function clearAllExpenses() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.clear();

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve();
    });
}

// Service Worker Registration
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('Service Worker registered'))
            .catch(err => console.log('Service Worker registration failed'));
    });
}

// Install Prompt Handler
let deferredPrompt;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.getElementById('installBtn').style.display = 'block';
});

document.getElementById('installBtn').addEventListener('click', async () => {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        console.log(`User response to the install prompt: ${outcome}`);
        deferredPrompt = null;
        document.getElementById('installBtn').style.display = 'none';
    }
});

// Offline Detection
window.addEventListener('online', () => {
    document.getElementById('offlineIndicator').style.display = 'none';
    showToast('Back online! 🟢', 'success');
});

window.addEventListener('offline', () => {
    document.getElementById('offlineIndicator').style.display = 'block';
    showToast('You are offline. Changes will sync when online. 📴', 'warning');
});

// Form Handling
document.getElementById('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const category = document.getElementById('category').value;
    const amount = parseFloat(document.getElementById('amount').value);
    const description = document.getElementById('description').value;
    const date = document.getElementById('date').value;

    if (!category || !amount || !date) {
        showToast('Please fill in all required fields', 'error');
        return;
    }

    try {
        await addExpense({ category, amount, description, date });
        showToast('✅ Expense added successfully!', 'success');
        document.getElementById('expenseForm').reset();
        document.getElementById('date').valueAsDate = new Date();
        await renderExpenses();
        updateStats();
    } catch (error) {
        showToast('❌ Failed to add expense', 'error');
        console.error(error);
    }
});

// Set today's date as default
document.getElementById('date').valueAsDate = new Date();

// Render Expenses
async function renderExpenses() {
    try {
        const expenses = await getAllExpenses();
        const searchTerm = document.getElementById('searchInput').value.toLowerCase();
        const filterCategory = document.getElementById('filterCategory').value;

        let filtered = expenses.filter(exp => {
            const matchesSearch = exp.description.toLowerCase().includes(searchTerm) ||
                                exp.category.toLowerCase().includes(searchTerm);
            const matchesCategory = !filterCategory || exp.category === filterCategory;
            return matchesSearch && matchesCategory;
        });

        const expensesList = document.getElementById('expensesList');

        if (filtered.length === 0) {
            expensesList.innerHTML = '<p class="empty-state">No expenses found. 📝</p>';
            return;
        }

        expensesList.innerHTML = filtered.map(exp => `
            <div class="expense-item">
                <div class="expense-left">
                    <div class="expense-category">${exp.category}</div>
                    <div class="expense-details">
                        <span>${exp.description || 'No description'}</span>
                        <span>📅 ${new Date(exp.date).toLocaleDateString()}</span>
                    </div>
                </div>
                <div class="expense-right">
                    <div class="expense-amount">₹${exp.amount.toFixed(2)}</div>
                    <button class="btn btn-danger btn-small" onclick="deleteExpenseHandler(${exp.id})">Delete</button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error rendering expenses:', error);
    }
}

// Delete Expense Handler
async function deleteExpenseHandler(id) {
    if (confirm('Are you sure you want to delete this expense?')) {
        try {
            await deleteExpense(id);
            showToast('✅ Expense deleted', 'success');
            await renderExpenses();
            updateStats();
        } catch (error) {
            showToast('❌ Failed to delete expense', 'error');
            console.error(error);
        }
    }
}

// Update Statistics
async function updateStats() {
    try {
        const expenses = await getAllExpenses();
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        // Total expenses
        const total = expenses.reduce((sum, exp) => sum + exp.amount, 0);
        document.getElementById('totalExpenses').textContent = `₹${total.toFixed(2)}`;

        // This month expenses
        const monthExpenses = expenses.filter(exp => exp.date.startsWith(currentMonth))
            .reduce((sum, exp) => sum + exp.amount, 0);
        document.getElementById('monthExpenses').textContent = `₹${monthExpenses.toFixed(2)}`;

        // Average per day
        const daysWithExpenses = new Set(expenses.map(exp => exp.date)).size;
        const avgPerDay = daysWithExpenses > 0 ? total / daysWithExpenses : 0;
        document.getElementById('avgExpenses').textContent = `₹${avgPerDay.toFixed(2)}`;
    } catch (error) {
        console.error('Error updating stats:', error);
    }
}

// Search and Filter
document.getElementById('searchInput').addEventListener('input', renderExpenses);
document.getElementById('filterCategory').addEventListener('change', renderExpenses);

// Clear All Button
document.getElementById('clearAllBtn').addEventListener('click', async () => {
    if (confirm('Are you sure you want to delete ALL expenses? This cannot be undone.')) {
        try {
            await clearAllExpenses();
            showToast('✅ All expenses cleared', 'success');
            await renderExpenses();
            updateStats();
        } catch (error) {
            showToast('❌ Failed to clear expenses', 'error');
            console.error(error);
        }
    }
});

// Toast Notification
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// Initialize App
async function initApp() {
    try {
        await initDB();
        await renderExpenses();
        updateStats();
        console.log('App initialized successfully');
    } catch (error) {
        console.error('Failed to initialize app:', error);
        showToast('Failed to initialize app', 'error');
    }
}

// Start app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
