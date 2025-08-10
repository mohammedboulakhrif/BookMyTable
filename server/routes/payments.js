const express = require('express');
const router = express.Router();
const paypal = require('../config/paypal');
const { sendInvoiceEmail } = require('../utils/emailService');
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const auth = require('../middleware/auth');

// Créer une commande PayPal
router.post('/create-paypal-order', auth, async (req, res) => {
    try {
        const { orderId } = req.body;

        // Récupérer la commande et les informations associées
        const order = await Order.findById(orderId)
            .populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant'
                }
            })
            .populate('items.menuItem');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Créer une commande PayPal (simulation)
        const request = new paypal.orders.OrdersCreateRequest();
        request.prefer("return=representation");
        request.requestBody({
            intent: 'CAPTURE',
            purchase_units: [{
                amount: {
                    currency_code: 'EUR',
                    value: order.totalAmount.toString()
                },
                description: `Commande pour ${order.reservation.restaurant.name}`
            }]
        });

        // Pour le test, on renvoie directement un ID de transaction simulé
        res.json({
            orderId: 'SIMULATED_PAYPAL_ORDER_ID_' + Date.now()
        });
    } catch (error) {
        console.error('Error creating PayPal order:', error);
        res.status(500).json({ message: 'Erreur lors de la création de la commande PayPal' });
    }
});

// Capturer le paiement PayPal (simulation de paiement réussi)
router.post('/capture-paypal-payment', auth, async (req, res) => {
    try {
        const { orderId, paypalOrderId } = req.body;

        // Récupérer la commande et toutes les informations nécessaires
        const order = await Order.findById(orderId)
            .populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant'
                }
            })
            .populate('items.menuItem');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Simuler une capture de paiement réussie
        const paymentResult = {
            status: 'COMPLETED',
            id: 'SIMULATED_PAYMENT_' + Date.now()
        };

        // Mettre à jour le statut de la commande
        order.status = 'preparing';
        order.paymentId = paymentResult.id;
        await order.save();

        // Envoyer la facture par email
        const emailSent = await sendInvoiceEmail(order, order.reservation, req.user);

        res.json({
            status: 'success',
            paymentId: paymentResult.id,
            emailSent
        });
    } catch (error) {
        console.error('Error capturing PayPal payment:', error);
        res.status(500).json({ message: 'Erreur lors de la capture du paiement' });
    }
});

module.exports = router; 