const express = require('express');
const router = express.Router();
const Reservation = require('../models/Reservation');
const Restaurant = require('../models/Restaurant');
const jwt = require('jsonwebtoken');
const auth = require('../middleware/auth');
const { sendConfirmationEmail } = require('../services/emailService');
const Order = require('../models/Order');

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
        return res.status(401).json({ message: 'No token provided' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ message: 'Invalid token' });
    }
};

// Create a reservation (client only)
router.post('/', auth, async (req, res) => {
    try {
        if (req.user.role !== 'client') {
            return res.status(403).json({ message: 'Seuls les clients peuvent faire des réservations' });
        }

        const { restaurantId, date, time, numberOfGuests, specialRequests } = req.body;

        // Vérifier si le restaurant existe
        const restaurant = await Restaurant.findById(restaurantId);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier si la date est dans le passé
        if (new Date(date) < new Date().setHours(0, 0, 0, 0)) {
            return res.status(400).json({ message: 'Impossible de réserver pour une date passée' });
        }

        // Vérifier si le créneau spécifique est fermé
        const dateTimeKey = `${date}T${time}:00`;
        const specificTimeSlot = restaurant.timeSlots.find(slot => 
            slot.datetime === dateTimeKey
        );

        // Si le créneau spécifique existe et est fermé
        if (specificTimeSlot && !specificTimeSlot.isOpen) {
            return res.status(400).json({ message: 'Ce créneau horaire est fermé' });
        }

        // Vérifier si l'heure est dans les horaires généraux (12h-23h)
        const timeHour = parseInt(time.split(':')[0]);
        if (timeHour < 12 || timeHour > 23) {
            return res.status(400).json({ message: 'Ce créneau horaire n\'est pas disponible' });
        }

        // Vérifier le nombre de tables déjà réservées pour ce créneau
        const startDate = new Date(date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(date);
        endDate.setHours(23, 59, 59, 999);

        const existingReservations = await Reservation.find({
            restaurant: restaurantId,
            date: {
                $gte: startDate,
                $lte: endDate
            },
            time: time,
            status: { $ne: 'cancelled' }
        });

        // Vérifier si des tables sont encore disponibles
        if (existingReservations.length >= restaurant.nombreDeTables) {
            return res.status(400).json({ 
                message: 'Désolé, ce créneau est complet. Toutes les tables sont réservées.',
                availableTables: 0,
                totalTables: restaurant.nombreDeTables,
                reservedTables: existingReservations.length
            });
        }

        // Créer la nouvelle réservation
        const reservation = new Reservation({
            client: req.user._id,
            restaurant: restaurantId,
            date,
            time,
            numberOfGuests,
            specialRequests,
            status: 'pending'
        });

        await reservation.save();

        // Retourner la réservation avec les informations sur les tables
        res.status(201).json({
            ...reservation.toObject(),
            availableTables: restaurant.nombreDeTables - (existingReservations.length + 1),
            totalTables: restaurant.nombreDeTables,
            reservedTables: existingReservations.length + 1
        });
    } catch (error) {
        console.error('Error creating reservation:', error);
        res.status(500).json({ message: 'Erreur lors de la création de la réservation' });
    }
});

// Get available time slots for a restaurant on a specific date
router.get('/:restaurantId/available-slots', auth, async (req, res) => {
    try {
        const { date } = req.query;
        if (!date) {
            return res.status(400).json({ message: 'La date est requise' });
        }

        const restaurant = await Restaurant.findById(req.params.restaurantId);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier les créneaux configurés pour cette date
        const dateStr = date; // Format YYYY-MM-DD
        const configuredSlots = {};
        
        if (restaurant.timeSlots && restaurant.timeSlots.length > 0) {
            restaurant.timeSlots.forEach(slot => {
                if (slot.datetime && slot.datetime.startsWith(dateStr)) {
                    const timePart = slot.datetime.split('T')[1];
                    const timeKey = timePart.substring(0, 5); // HH:mm
                    configuredSlots[timeKey] = {
                        isOpen: slot.isOpen,
                        tablesAvailable: slot.tablesAvailable
                    };
                }
            });
        }

        // Obtenir toutes les réservations pour cette date
        const reservations = await Reservation.find({
            restaurant: req.params.restaurantId,
            date: {
                $gte: new Date(date).setHours(0, 0, 0),
                $lt: new Date(date).setHours(23, 59, 59)
            },
            status: { $in: ['confirmed', 'pending'] } // Inclure les réservations en attente
        });

        // Regrouper les réservations par créneau horaire
        const reservationsByTime = {};
        reservations.forEach(reservation => {
            if (!reservationsByTime[reservation.time]) {
                reservationsByTime[reservation.time] = 0;
            }
            reservationsByTime[reservation.time]++;
        });

        // Générer les créneaux disponibles
        const availableSlots = [];

        // Générer des créneaux de 30 minutes de 12h à 23h00
        for (let hour = 12; hour <= 23; hour++) {
            // Pour 23h, on ne génère que 23:00 (pas 23:30)
            const minutesArray = hour === 23 ? ['00'] : ['00', '30'];
            
            for (let minutes of minutesArray) {
                const time = `${hour.toString().padStart(2, '0')}:${minutes}`;
                
                // Vérifier si le créneau est configuré
                const configuredSlot = configuredSlots[time];
                const isOpen = configuredSlot ? configuredSlot.isOpen : true;
                
                // Seulement ajouter les créneaux ouverts
                if (isOpen) {
                    const reservationsCount = reservationsByTime[time] || 0;
                    const tablesAvailable = Math.max(0, restaurant.nombreDeTables - reservationsCount);
                    
                    availableSlots.push({
                        time,
                        tablesAvailable,
                        isFull: tablesAvailable === 0
                    });
                }
            }
        }

        res.json(availableSlots);
    } catch (error) {
        console.error('Error getting available slots:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des créneaux disponibles' });
    }
});

// Get all reservations for a client
router.get('/my-reservations', auth, async (req, res) => {
    try {
        const reservations = await Reservation.find({ client: req.user._id })
            .populate('restaurant', 'name')
            .sort({ date: 1, time: 1 });
        res.json(reservations);
    } catch (error) {
        res.status(500).json({ message: 'Erreur lors de la récupération des réservations' });
    }
});

// Get all reservations for a restaurant (restaurateur only)
router.get('/restaurant/:restaurantId', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.restaurantId);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant not found' });
        }

        // Vérifier que l'utilisateur est bien le propriétaire du restaurant
        if (restaurant.owner.toString() !== req.user.id.toString()) {
            return res.status(403).json({ message: 'Not authorized to view these reservations' });
        }

        const reservations = await Reservation.find({ 
            restaurant: req.params.restaurantId,
            status: { $ne: 'cancelled' }  // Exclure les réservations annulées
        })
        .populate('client', 'nom prenom email')  // Inclure les informations du client
        .sort({ date: 1, time: 1 });  // Trier par date et heure

        res.json(reservations);
    } catch (error) {
        console.error('Error fetching reservations:', error);
        res.status(500).json({ message: 'Error fetching reservations', error: error.message });
    }
});

// Cancel a reservation
router.put('/:id/cancel', auth, async (req, res) => {
    try {
        const reservation = await Reservation.findById(req.params.id);
        if (!reservation) {
            return res.status(404).json({ message: 'Réservation non trouvée' });
        }

        if (reservation.client.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à annuler cette réservation' });
        }

        // Vérifier si une commande existe pour cette réservation
        const existingOrder = await Order.findOne({ reservation: reservation._id });
        
        if (existingOrder) {
            return res.status(400).json({ 
                message: 'Impossible d\'annuler la réservation car une commande est déjà associée'
            });
        }

        reservation.status = 'cancelled';
        await reservation.save();

        res.json(reservation);
    } catch (error) {
        console.error('Error cancelling reservation:', error);
        res.status(500).json({ message: 'Erreur lors de l\'annulation de la réservation' });
    }
});

// Update reservation status (restaurateur only)
router.patch('/:id/status', auth, async (req, res) => {
    try {
        const { status } = req.body;
        if (!['confirmed', 'cancelled'].includes(status)) {
            return res.status(400).json({ message: 'Statut invalide. Les statuts possibles sont: confirmed, cancelled' });
        }

        // Récupérer la réservation avec toutes les informations nécessaires
        const reservation = await Reservation.findById(req.params.id)
            .populate({
                path: 'restaurant',
                select: 'name owner'
            })
            .populate({
                path: 'client',
                select: 'name email'
            });

        if (!reservation) {
            return res.status(404).json({ message: 'Réservation non trouvée' });
        }

        // Vérifier que l'utilisateur est bien le restaurateur
        if (req.user.role !== 'restaurateur' || reservation.restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Seul le restaurateur peut modifier le statut des réservations' });
        }

        // Vérifier que nous avons l'email du client
        if (!reservation.client.email) {
            return res.status(400).json({ message: 'Email du client manquant, impossible d\'envoyer la confirmation' });
        }

        // Mettre à jour le statut
        reservation.status = status;
        await reservation.save();

        // Si la réservation est confirmée, envoyer un e-mail
        let emailSent = false;
        if (status === 'confirmed') {
            console.log('Tentative d\'envoi d\'email pour la réservation:', {
                reservationId: reservation._id,
                clientEmail: reservation.client.email,
                restaurantName: reservation.restaurant.name
            });
            
            emailSent = await sendConfirmationEmail(reservation);
            
            if (!emailSent) {
                console.error('Échec de l\'envoi de l\'email pour la réservation:', reservation._id);
            }
        }

        res.json({ 
            message: `Réservation ${status === 'confirmed' ? 'confirmée' : 'annulée'} avec succès${emailSent ? ' et email envoyé' : ''}`,
            reservation,
            emailSent
        });
    } catch (error) {
        console.error('Error updating reservation status:', error);
        res.status(500).json({ message: 'Erreur lors de la mise à jour du statut de la réservation' });
    }
});

// Obtenir une réservation spécifique
router.get('/:id', auth, async (req, res) => {
    try {
        const reservation = await Reservation.findOne({
            _id: req.params.id,
            client: req.user._id
        }).populate({
            path: 'restaurant',
            select: 'name _id'
        });

        if (!reservation) {
            return res.status(404).json({ message: 'Réservation non trouvée' });
        }

        res.json(reservation);
    } catch (error) {
        console.error('Error fetching reservation:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération de la réservation' });
    }
});

// Delete a reservation (restaurateur only)
router.delete('/:id', auth, async (req, res) => {
    try {
        const reservation = await Reservation.findById(req.params.id)
            .populate('restaurant', 'owner');

        if (!reservation) {
            return res.status(404).json({ message: 'Réservation non trouvée' });
        }

        // Vérifier que l'utilisateur est bien le propriétaire du restaurant
        if (req.user.role !== 'restaurateur' || reservation.restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Seul le restaurateur peut supprimer les réservations' });
        }

        // Vérifier si une commande existe pour cette réservation
        const existingOrder = await Order.findOne({ reservation: reservation._id });
        
        if (existingOrder) {
            return res.status(400).json({ 
                message: 'Impossible de supprimer la réservation car une commande est associée. Annulez d\'abord la commande.'
            });
        }

        await Reservation.findByIdAndDelete(req.params.id);

        res.json({ message: 'Réservation supprimée avec succès' });
    } catch (error) {
        console.error('Error deleting reservation:', error);
        res.status(500).json({ message: 'Erreur lors de la suppression de la réservation' });
    }
});

module.exports = router; 