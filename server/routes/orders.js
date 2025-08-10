const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Reservation = require('../models/Reservation');
const MenuItem = require('../models/MenuItem');
const auth = require('../middleware/auth');
const { sendOrderConfirmationEmail, sendPaymentReceipt } = require('../services/emailService');

// Créer une nouvelle commande
router.post('/', auth, async (req, res) => {
    try {
        const { reservation, items } = req.body;
        console.log('Received order request:', { reservation, items });

        // Vérifier que la réservation existe et appartient à l'utilisateur
        const reservationDoc = await Reservation.findOne({
            _id: reservation,
            client: req.user._id
        }).populate('restaurant');

        if (!reservationDoc) {
            return res.status(404).json({ message: 'Réservation non trouvée' });
        }

        console.log('Found reservation:', reservationDoc);

        // Créer la commande
        const order = new Order({
            user: req.user._id,
            reservation,
            items,
            orderStatus: 'pending',
            paymentStatus: 'pending',
            paymentDetails: {
                method: 'cash', // Par défaut, on met en paiement sur place
                paymentDate: null
            }
        });

        console.log('Created order object:', order);

        await order.save();
        console.log('Order saved successfully');

        // Populate les informations nécessaires
        await order.populate([
            {
                path: 'reservation',
                populate: {
                    path: 'restaurant'
                }
            },
            {
                path: 'items.menuItem'
            },
            {
                path: 'user'
            }
        ]);

        // Envoyer l'email de confirmation de commande
        try {
            await sendOrderConfirmationEmail(order);
            order.emailSent = true;
            await order.save();
        } catch (emailError) {
            console.error('Erreur lors de l\'envoi de l\'email de confirmation:', emailError);
            // On continue même si l'envoi de l'email échoue
        }

        res.status(201).json(order);
    } catch (error) {
        console.error('Detailed error in order creation:', error);
        if (error.errors) {
            console.error('Validation errors:', error.errors);
        }
        res.status(500).json({ 
            message: 'Erreur lors de la création de la commande',
            details: error.message
        });
    }
});

// Obtenir toutes les commandes d'un client
router.get('/my-orders', auth, async (req, res) => {
    try {
        // Récupérer toutes les réservations du client
        const reservations = await Reservation.find({ 
            client: req.user._id 
        }).select('_id');

        // Récupérer toutes les commandes pour ces réservations
        const orders = await Order.find({
            reservation: { $in: reservations.map(r => r._id) }
        })
        .populate({
            path: 'reservation',
            select: '_id date time numberOfGuests status',
            populate: {
                path: 'restaurant',
                select: 'name'
            }
        })
        .populate('items.menuItem', 'name price description category')
        .sort('-createdAt');

        res.json(orders);
    } catch (error) {
        console.error('Error fetching client orders:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des commandes' });
    }
});

// Obtenir les commandes d'un restaurant
router.get('/restaurant/:restaurantId', auth, async (req, res) => {
    try {
        // Récupérer toutes les réservations du restaurant
        const reservations = await Reservation.find({ 
            restaurant: req.params.restaurantId 
        }).select('_id');

        // Récupérer toutes les commandes pour ces réservations
        const orders = await Order.find({
            reservation: { $in: reservations }
        })
        .populate({
            path: 'reservation',
            select: '_id date time numberOfGuests status',
            populate: {
                path: 'client',
                select: 'name email'
            }
        })
        .populate('items.menuItem', 'name price description category')
        .sort('-createdAt');

        console.log('Orders found:', orders);
        res.json(orders);
    } catch (error) {
        console.error('Error fetching restaurant orders:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des commandes' });
    }
});

// Mettre à jour le statut d'une commande (restaurateur uniquement)
router.put('/:orderId/status', auth, async (req, res) => {
    try {
        const { status } = req.body;
        const order = await Order.findById(req.params.orderId)
            .populate({
                path: 'reservation',
                populate: { path: 'restaurant' }
            });

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (order.reservation.restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier cette commande' });
        }

        // Mettre à jour uniquement le statut de la commande sans déclencher la validation
        const updatedOrder = await Order.findByIdAndUpdate(
            req.params.orderId,
            { orderStatus: status },
            { new: true, runValidators: false }
        );

        res.json(updatedOrder);
    } catch (error) {
        console.error('Error updating order status:', error);
        res.status(500).json({ message: 'Erreur lors de la mise à jour du statut de la commande' });
    }
});

// Obtenir une commande spécifique
router.get('/:orderId', auth, async (req, res) => {
    try {
        const order = await Order.findById(req.params.orderId)
            .populate([
                {
                    path: 'reservation',
                    populate: {
                        path: 'restaurant'
                    }
                },
                {
                    path: 'items.menuItem'
                }
            ]);

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Vérifier que l'utilisateur est autorisé à voir cette commande
        if (order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à voir cette commande' });
        }

        res.json(order);
    } catch (error) {
        console.error('Error fetching order:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération de la commande' });
    }
});

// Route pour mettre à jour le statut de paiement
router.post('/:orderId/payment', auth, async (req, res) => {
    try {
        const { paymentDetails } = req.body;
        const order = await Order.findById(req.params.orderId)
            .populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant'
                }
            })
            .populate('items.menuItem')
            .populate('user');

        if (!order) {
            return res.status(404).json({ message: 'Commande non trouvée' });
        }

        // Vérifier que l'utilisateur est autorisé à payer cette commande
        if (order.user._id.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à payer cette commande' });
        }

        // Mettre à jour le statut en fonction de la méthode de paiement
        if (paymentDetails.method === 'paypal') {
            order.paymentStatus = 'paid';
            order.orderStatus = 'preparing'; // La commande passe en préparation
        } else if (paymentDetails.method === 'cash') {
            order.paymentStatus = 'pending'; // Le paiement reste en attente
            order.orderStatus = 'pending'; // La commande reste en attente
        }
        
        order.paymentDetails = paymentDetails;
        
        // Envoyer le reçu de paiement
        try {
            // Pour PayPal, envoyer le reçu immédiatement
            if (paymentDetails.method === 'paypal') {
                await sendPaymentReceipt(order);
            }
            // Pour le paiement sur place, envoyer une confirmation avec les détails
            else if (paymentDetails.method === 'cash') {
                await sendOrderConfirmationEmail(order);
            }
            order.emailSent = true;
        } catch (emailError) {
            console.error('Erreur lors de l\'envoi des emails:', emailError);
            // On continue même si l'envoi des emails échoue
        }

        await order.save();

        res.json(order);
    } catch (error) {
        console.error('Error processing payment:', error);
        res.status(500).json({ message: 'Erreur lors du traitement du paiement' });
    }
});

module.exports = router; 