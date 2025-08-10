const paypal = require('@paypal/checkout-server-sdk');

// Créer un environnement PayPal Sandbox
const environment = new paypal.core.SandboxEnvironment(
    process.env.PAYPAL_CLIENT_ID || 'YOUR_SANDBOX_CLIENT_ID',
    process.env.PAYPAL_CLIENT_SECRET || 'YOUR_SANDBOX_SECRET'
);

const client = new paypal.core.PayPalHttpClient(environment);

module.exports = client; 