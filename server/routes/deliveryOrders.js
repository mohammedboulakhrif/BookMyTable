const express = require('express');
const router = express.Router();
const DeliveryOrder = require('../models/DeliveryOrder');
const Restaurant = require('../models/Restaurant');
const auth = require('../middleware/auth');
const { sendOrderConfirmationEmail, sendPaymentReceipt, sendDeliveryPaymentReceipt } = require('../services/emailService');

// Créer une nouvelle commande avec livraison
router.post('/', auth, async (req, res) => {
    try {
        const { restaurant, items, deliveryAddress, phoneNumber } = req.body;

        // Vérifier que le restaurant existe
        const restaurantDoc = await Restaurant.findById(restaurant);
        if (!restaurantDoc) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Créer la commande
        const order = new DeliveryOrder({
            user: req.user._id,
            restaurant,
            items,
            deliveryAddress,
            phoneNumber,
            paymentDetails: {
                method: 'paypal' // Pour les commandes avec livraison, uniquement PayPal est accepté
            }
        });

        await order.save();

        // Populate les informations nécessaires
        await order.populate([
            {
                path: 'restaurant'
            },
            {
                path: 'items.menuItem'
            },
            {
                path: 'user'
            }
        ]);

        res.status(201).json(order);
    } catch (error) {
        console.error('Error creating delivery order:', error);
        res.status(500).json({ message: 'Erreur lors de la création de la commande' });
    }
});

// Obtenir les commandes avec livraison d'un utilisateur
router.get('/user', auth, async (req, res) => {
    try {
        const orders = await DeliveryOrder.find({ user: req.user._id })
            .populate('restaurant')
            .populate('items.menuItem')
            .sort({ createdAt: -1 });

        res.json(orders);
    } catch (error) {
        console.error('Error fetching user delivery orders:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des commandes' });
    }
});

// Obtenir une commande spécifique
router.get('/:orderId', auth, async (req, res) => {
    try {
        const order = await DeliveryOrder.findOne({
            _id: req.params.orderId,
            user: req.user._id
        })
        .populate('restaurant')
        .populate('items.menuItem')
        .populate('user');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        res.json(order);
    } catch (error) {
        console.error('Error fetching delivery order:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération de la commande' });
    }
});

// Mettre à jour le statut de paiement
router.post('/:orderId/payment', auth, async (req, res) => {
    try {
        const { paymentDetails } = req.body;
        const order = await DeliveryOrder.findOne({
            _id: req.params.orderId,
            user: req.user._id
        })
        .populate('restaurant')
        .populate('items.menuItem')
        .populate('user');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Pour les commandes avec livraison, on accepte uniquement PayPal
        if (paymentDetails.method !== 'paypal') {
            return res.status(400).json({ message: 'Seul le paiement PayPal est accepté pour les livraisons' });
        }

        // Mettre à jour uniquement le statut de paiement
        order.paymentStatus = 'paid';
        order.paymentDetails = paymentDetails;
        
        // La commande reste en 'pending' jusqu'à ce que le restaurateur la confirme
        // Le temps de livraison estimé sera défini lors de la confirmation par le restaurateur
        
        // Envoyer le reçu de paiement avec le nouveau template
        try {
            await sendDeliveryPaymentReceipt(order);
            order.emailSent = true;
        } catch (emailError) {
            console.error('Erreur lors de l\'envoi des emails:', emailError);
        }

        await order.save();
        res.json(order);
    } catch (error) {
        console.error('Error processing payment:', error);
        res.status(500).json({ message: 'Erreur lors du traitement du paiement' });
    }
});

// Annuler une commande
router.post('/:orderId/cancel', auth, async (req, res) => {
    try {
        const order = await DeliveryOrder.findOne({
            _id: req.params.orderId,
            user: req.user._id,
            orderStatus: 'pending' // On peut annuler uniquement les commandes en attente
        });

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée ou ne peut pas être annulée' });
        }

        order.orderStatus = 'cancelled';
        await order.save();

        res.json(order);
    } catch (error) {
        console.error('Error cancelling order:', error);
        res.status(500).json({ message: 'Erreur lors de l\'annulation de la commande' });
    }
});

// Obtenir les commandes d'un restaurant spécifique
router.get('/restaurant/:restaurantId', auth, async (req, res) => {
    try {
        const orders = await DeliveryOrder.find({ 
            restaurant: req.params.restaurantId 
        })
        .populate('restaurant')
        .populate('items.menuItem')
        .populate('user')
        .sort({ createdAt: -1 });

        res.json(orders);
    } catch (error) {
        console.error('Error fetching restaurant delivery orders:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des commandes' });
    }
});

// Mettre à jour le statut d'une commande
router.put('/:orderId/status', auth, async (req, res) => {
    try {
        const { status } = req.body;
        const order = await DeliveryOrder.findById(req.params.orderId)
            .populate('restaurant')
            .populate('items.menuItem')
            .populate('user');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Vérifier que le statut est valide
        const validStatuses = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: 'Statut invalide' });
        }

        order.orderStatus = status;
        
        // Gérer les cas spéciaux selon le statut
        switch (status) {
            case 'confirmed':
                // Calculer le temps de livraison estimé (45 minutes après la confirmation)
                order.estimatedDeliveryTime = new Date(Date.now() + 45 * 60000);
                break;
            case 'delivered':
                order.deliveredAt = new Date();
                break;
        }

        await order.save();
        res.json(order);
    } catch (error) {
        console.error('Error updating order status:', error);
        res.status(500).json({ message: 'Erreur lors de la mise à jour du statut' });
    }
});

module.exports = router; 