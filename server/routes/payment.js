const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const auth = require('../middleware/auth');
const axios = require('axios');

// Configuration PayPal
const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET;
const PAYPAL_API = process.env.NODE_ENV === 'production'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';

// Fonction pour obtenir un access token PayPal
async function getPayPalAccessToken() {
    const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64');
    const response = await axios.post(`${PAYPAL_API}/v1/oauth2/token`, 
        'grant_type=client_credentials',
        {
            headers: {
                'Authorization': `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
        }
    );
    return response.data.access_token;
}

// Créer une commande PayPal
router.post('/create-paypal-order', auth, async (req, res) => {
    try {
        const { orderId, total } = req.body;

        // Vérifier que la commande existe et appartient à l'utilisateur
        const order = await Order.findOne({ 
            _id: orderId,
            user: req.user._id
        });

        if (!order) {
            return res.status(404).json({ message: "Commande non trouvée" });
        }

        const accessToken = await getPayPalAccessToken();

        const response = await axios.post(
            `${PAYPAL_API}/v2/checkout/orders`,
            {
                intent: "CAPTURE",
                purchase_units: [
                    {
                        amount: {
                            currency_code: "CAD",
                            value: total.toString()
                        },
                        description: `Commande #${orderId}`
                    }
                ]
            },
            {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                }
            }
        );

        // Mettre à jour la commande avec l'ID PayPal
        order.paypalOrderId = response.data.id;
        await order.save();

        res.json({ orderID: response.data.id });
    } catch (error) {
        console.error('Erreur création commande PayPal:', error);
        res.status(500).json({ message: "Erreur lors de la création de la commande PayPal" });
    }
});

// Capturer le paiement PayPal
router.post('/capture-paypal-order', auth, async (req, res) => {
    try {
        const { orderID, orderId } = req.body;

        // Vérifier que la commande existe et appartient à l'utilisateur
        const order = await Order.findOne({ 
            _id: orderId,
            user: req.user._id
        });

        if (!order) {
            return res.status(404).json({ message: "Commande non trouvée" });
        }

        const accessToken = await getPayPalAccessToken();

        const response = await axios.post(
            `${PAYPAL_API}/v2/checkout/orders/${orderID}/capture`,
            {},
            {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                }
            }
        );

        if (response.data.status === 'COMPLETED') {
            // Mettre à jour le statut de la commande
            order.status = 'paid';
            order.paymentDetails = {
                method: 'paypal',
                transactionId: response.data.purchase_units[0].payments.captures[0].id,
                paymentDate: new Date()
            };
            await order.save();

            // Envoyer l'email de confirmation ici
            await sendOrderConfirmationEmail(order);

            res.json({ success: true });
        } else {
            res.status(400).json({ message: "Le paiement n'a pas été complété" });
        }
    } catch (error) {
        console.error('Erreur capture paiement PayPal:', error);
        res.status(500).json({ message: "Erreur lors de la capture du paiement" });
    }
});

module.exports = router; 