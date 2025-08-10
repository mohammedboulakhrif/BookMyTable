const express = require('express');
const router = express.Router();
const Restaurant = require('../models/Restaurant');
const MenuItem = require('../models/MenuItem');
const jwt = require('jsonwebtoken');
const Reservation = require('../models/Reservation');
const auth = require('../middleware/auth');
const DeliveryOrder = require('../models/DeliveryOrder');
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

// Get all restaurants (public)
router.get('/', async (req, res) => {
    try {
        const restaurants = await Restaurant.find()
            .select('name description cuisine priceRange address image averageRating reviewCount')
            .sort({ createdAt: -1 });
        res.json(restaurants);
    } catch (error) {
        console.error('Erreur lors de la récupération des restaurants:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des restaurants' });
    }
});

// Get restaurants owned by the authenticated user
router.get('/owner/:id', auth, async (req, res) => {
    try {
        // Vérifier que l'ID dans l'URL correspond à l'utilisateur authentifié
        if (req.params.id !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé' });
        }
        
        const restaurants = await Restaurant.find({ owner: req.user._id })
            .select('name description cuisine priceRange address image rating')
            .sort({ createdAt: -1 });

        if (!restaurants) {
            return res.status(404).json({ message: 'Aucun restaurant trouvé' });
        }

        res.json(restaurants);
    } catch (err) {
        console.error('Error fetching owner restaurants:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get statistics for owner's restaurants
router.get('/owner/:id/stats', auth, async (req, res) => {
    try {
        // Vérifier que l'ID dans l'URL correspond à l'utilisateur authentifié
        if (req.params.id !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé' });
        }

        const restaurants = await Restaurant.find({ owner: req.user._id });
        const restaurantIds = restaurants.map(restaurant => restaurant._id);
        
        // Récupérer toutes les réservations pour les restaurants de l'utilisateur
        const reservations = await Reservation.find({
            restaurant: { $in: restaurantIds }
        });

        // Calculer les statistiques
        const currentDate = new Date();
        const currentMonth = currentDate.getMonth();
        const currentYear = currentDate.getFullYear();

        const currentMonthReservations = reservations.filter(reservation => {
            const reservationDate = new Date(reservation.date);
            return reservationDate.getMonth() === currentMonth && 
                   reservationDate.getFullYear() === currentYear;
        });

        // Calculer la moyenne des notes
        let totalRating = 0;
        let ratedRestaurants = 0;
        restaurants.forEach(restaurant => {
            if (restaurant.rating) {
                totalRating += restaurant.rating;
                ratedRestaurants++;
            }
        });

        const stats = {
            totalRestaurants: restaurants.length,
            totalReservations: reservations.length,
            monthlyReservations: currentMonthReservations.length,
            averageRating: ratedRestaurants > 0 ? (totalRating / ratedRestaurants).toFixed(1) : 0,
            // Estimation du revenu basée sur un prix moyen par réservation
            estimatedMonthlyRevenue: currentMonthReservations.reduce((total, res) => 
                total + (res.numberOfGuests * 25), 0), // 25€ par personne en moyenne
            restaurantsWithReservations: restaurants.filter(r => 
                reservations.some(res => res.restaurant.toString() === r._id.toString())
            ).length
        };

        res.json(stats);
    } catch (err) {
        console.error('Error getting stats:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get all slots with status for restaurant owners (includes closed and full slots)
router.get('/:id/all-slots', auth, async (req, res) => {
    try {
        const { date } = req.query;
        if (!date) {
            return res.status(400).json({ message: 'Date parameter is required' });
        }

        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant ou un restaurateur (pour les tests)
        if (restaurant.owner.toString() !== req.user._id.toString() && req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Non autorisé à voir ces créneaux' });
        }

        const startDate = new Date(date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(date);
        endDate.setHours(23, 59, 59, 999);

        // Récupérer les réservations pour cette date
        const reservations = await Reservation.find({
            restaurant: req.params.id,
            date: {
                $gte: startDate,
                $lte: endDate
            },
            status: { $in: ['confirmed', 'pending'] }
        }).select('time status');

        // Grouper les réservations par heure et statut
        const reservationsByTime = {};
        reservations.forEach(reservation => {
            if (!reservationsByTime[reservation.time]) {
                reservationsByTime[reservation.time] = { confirmed: 0, pending: 0 };
            }
            reservationsByTime[reservation.time][reservation.status]++;
        });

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

        // Générer TOUS les créneaux de 12h à 23h avec intervalles de 30 minutes
        const allSlots = {};
        for (let hour = 12; hour <= 23; hour++) {
            // Pour 23h, on ne génère que 23:00 (pas 23:30)
            const minutesArray = hour === 23 ? ['00'] : ['00', '30'];
            
            for (let minutes of minutesArray) {
                const time = `${hour.toString().padStart(2, '0')}:${minutes}`;
                
                // Vérifier si le créneau est configuré
                const configuredSlot = configuredSlots[time];
                const isOpen = configuredSlot ? configuredSlot.isOpen : true;
                
                const reservationsForTime = reservationsByTime[time] || { confirmed: 0, pending: 0 };
                const totalReserved = reservationsForTime.confirmed + reservationsForTime.pending;
                const availableTables = Math.max(0, restaurant.nombreDeTables - totalReserved);
                
                allSlots[time] = {
                    isOpen: isOpen,
                    confirmed: reservationsForTime.confirmed,
                    pending: reservationsForTime.pending,
                    totalReservations: totalReserved,
                    availableTables: availableTables,
                    totalTables: restaurant.nombreDeTables,
                    isFull: totalReserved >= restaurant.nombreDeTables
                };
            }
        }

        res.json(allSlots);
    } catch (err) {
        console.error('Error fetching all slots:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get a specific restaurant
router.get('/:id', async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }
        res.json(restaurant);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Create a restaurant
router.post('/', auth, async (req, res) => {
    const restaurant = new Restaurant({
        ...req.body,
        owner: req.user.id
    });

    try {
        const newRestaurant = await restaurant.save();
        res.status(201).json(newRestaurant);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Update a restaurant
router.put('/:id', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire
        if (restaurant.owner.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Non autorisé' });
        }

        const updatedRestaurant = await Restaurant.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true }
        );
        res.json(updatedRestaurant);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete a restaurant
router.delete('/:id', auth, async (req, res) => {
    try {
        // Vérifier d'abord si le restaurant existe
        const restaurantId = req.params.id;
        const restaurant = await Restaurant.findById(restaurantId);
        
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé' });
        }

        // Utiliser la nouvelle méthode statique pour supprimer le restaurant et ses données associées
        await Restaurant.deleteRestaurantAndRelated(restaurantId);
        
        res.json({ message: 'Restaurant et données associées supprimés avec succès' });
    } catch (err) {
        console.error('Error deleting restaurant:', err);
        res.status(500).json({ message: err.message });
    }
});

// Obtenir le menu d'un restaurant
router.get('/:id/menu', auth, async (req, res) => {
    try {
        const menuItems = await MenuItem.find({ 
            restaurant: req.params.id,
            isAvailable: true 
        }).sort('category');
        res.json(menuItems);
    } catch (error) {
        console.error('Error fetching menu:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération du menu' });
    }
});

// Ajouter un élément au menu (restaurateur uniquement)
router.post('/:id/menu', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier ce menu' });
        }

        const menuItem = new MenuItem({
            ...req.body,
            restaurant: req.params.id
        });

        await menuItem.save();
        res.status(201).json(menuItem);
    } catch (error) {
        console.error('Error adding menu item:', error);
        res.status(500).json({ message: 'Erreur lors de l\'ajout de l\'élément au menu' });
    }
});

// Modifier un élément du menu (restaurateur uniquement)
router.put('/:id/menu/:itemId', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier ce menu' });
        }

        const menuItem = await MenuItem.findOneAndUpdate(
            { _id: req.params.itemId, restaurant: req.params.id },
            req.body,
            { new: true }
        );

        if (!menuItem) {
            return res.status(404).json({ message: 'Élément du menu non trouvé' });
        }

        res.json(menuItem);
    } catch (error) {
        console.error('Error updating menu item:', error);
        res.status(500).json({ message: 'Erreur lors de la modification de l\'élément du menu' });
    }
});

// Supprimer un élément du menu (restaurateur uniquement)
router.delete('/:id/menu/:itemId', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier ce menu' });
        }

        const menuItem = await MenuItem.findOneAndDelete({
            _id: req.params.itemId,
            restaurant: req.params.id
        });

        if (!menuItem) {
            return res.status(404).json({ message: 'Élément du menu non trouvé' });
        }

        res.json({ message: 'Élément du menu supprimé avec succès' });
    } catch (error) {
        console.error('Error deleting menu item:', error);
        res.status(500).json({ message: 'Erreur lors de la suppression de l\'élément du menu' });
    }
});

// Get time slots for a restaurant
router.get('/:id/timeslots', async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }
        res.json(restaurant.timeSlots);
    } catch (error) {
        res.status(500).json({ message: 'Erreur lors de la récupération des horaires', error: error.message });
    }
});

// Update time slots for a restaurant (owner only)
router.put('/:id/timeslots', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier les horaires' });
        }

        // Validate time slots format
        const timeSlots = req.body;
        console.log('Received time slots:', timeSlots);

        if (!Array.isArray(timeSlots)) {
            return res.status(400).json({ message: 'Format des horaires invalide' });
        }

        // Normalize and validate each time slot
        const normalizedTimeSlots = timeSlots.map(slot => {
            console.log('Processing slot:', slot);

            // Vérifier les champs requis
            if (!slot || typeof slot !== 'object') {
                throw new Error('Format de créneau horaire invalide');
            }

            const datetime = slot.datetime || slot.date; // Compatibilité avec l'ancien format
            if (!datetime) {
                throw new Error('Le champ datetime est requis');
            }

            // Validate datetime format
            if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(datetime)) {
                throw new Error(`Format de date/heure invalide pour ${datetime}. Utilisez le format : YYYY-MM-DDTHH:mm:00`);
            }

            // Ensure isOpen is a boolean
            const isOpen = typeof slot.isOpen === 'boolean' ? slot.isOpen : true;

            // Ensure tablesAvailable is a number
            const tablesAvailable = typeof slot.tablesAvailable === 'number' ? 
                slot.tablesAvailable : 
                (restaurant.nombreDeTables || 1);

            const normalizedSlot = {
                datetime,
                isOpen,
                tablesAvailable: isOpen ? tablesAvailable : 0
            };

            console.log('Normalized slot:', normalizedSlot);
            return normalizedSlot;
        });

        console.log('Final normalized time slots:', normalizedTimeSlots);

        restaurant.timeSlots = normalizedTimeSlots;
        await restaurant.save();
        
        res.json(restaurant.timeSlots);
    } catch (error) {
        console.error('Error updating time slots:', error);
        res.status(400).json({ 
            message: error.message || 'Erreur lors de la mise à jour des horaires'
        });
    }
});

// Update number of tables for a restaurant
router.put('/:id/tables', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé' });
        }

        const { nombreDeTables } = req.body;
        if (!nombreDeTables || nombreDeTables < 1) {
            return res.status(400).json({ message: 'Le nombre de tables doit être supérieur à 0' });
        }

        restaurant.nombreDeTables = nombreDeTables;
        await restaurant.save();

        res.json({ message: 'Nombre de tables mis à jour avec succès', nombreDeTables });
    } catch (err) {
        console.error('Error updating number of tables:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get all reservations for a restaurant (restaurateur only)
router.get('/:id/reservations', auth, async (req, res) => {
    try {
        console.log('=== RESERVATIONS REQUEST ===');
        console.log('User ID:', req.user._id || req.user.id);
        console.log('User object:', req.user);
        console.log('Restaurant ID:', req.params.id);
        
        // Déclarer userId en premier
        const userId = req.user._id || req.user.id;
        
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            console.log('Restaurant not found:', req.params.id);
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        console.log('Restaurant owner:', restaurant.owner.toString());
        console.log('Requesting user:', userId.toString());

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (restaurant.owner.toString() !== userId.toString()) {
            console.log('User not authorized - not the owner');
            return res.status(403).json({ message: 'Non autorisé à voir ces réservations' });
        }

        const reservations = await Reservation.find({
            restaurant: req.params.id
        })
        .populate('client', 'name email')
        .sort({ date: -1, time: -1 });

        console.log('Found reservations:', reservations.length);
        res.json(reservations);
    } catch (err) {
        console.error('Error fetching reservations:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get reservations for a specific date
router.get('/:id/reservations-by-date', auth, async (req, res) => {
    try {
        const { date } = req.query;
        if (!date) {
            return res.status(400).json({ message: 'Date parameter is required' });
        }

        const startDate = new Date(date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(date);
        endDate.setHours(23, 59, 59, 999);

        const reservations = await Reservation.find({
            restaurant: req.params.id,
            date: {
                $gte: startDate,
                $lte: endDate
            },
            status: { $in: ['confirmed', 'pending'] }  // Inclure les réservations confirmées et en attente
        }).select('time status');

        // Grouper les réservations par statut
        const reservationsByStatus = reservations.reduce((acc, res) => {
            if (!acc[res.time]) {
                acc[res.time] = { confirmed: 0, pending: 0 };
            }
            acc[res.time][res.status]++;
            return acc;
        }, {});

        res.json(reservationsByStatus);
    } catch (err) {
        console.error('Error fetching reservations:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get available slots for clients (public route for reservation purposes)
router.get('/:id/available-slots', auth, async (req, res) => {
    try {
        const { date } = req.query;
        if (!date) {
            return res.status(400).json({ message: 'Date parameter is required' });
        }

        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        const startDate = new Date(date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(date);
        endDate.setHours(23, 59, 59, 999);

        // Récupérer les réservations pour cette date
        const reservations = await Reservation.find({
            restaurant: req.params.id,
            date: {
                $gte: startDate,
                $lte: endDate
            },
            status: { $in: ['confirmed', 'pending'] }
        }).select('time status');

        // Grouper les réservations par heure et statut
        const reservationsByTime = {};
        reservations.forEach(reservation => {
            if (!reservationsByTime[reservation.time]) {
                reservationsByTime[reservation.time] = { confirmed: 0, pending: 0 };
            }
            reservationsByTime[reservation.time][reservation.status]++;
        });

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

        // Générer les créneaux de 12h à 23h avec intervalles de 30 minutes
        const availableSlots = {};
        for (let hour = 12; hour <= 23; hour++) {
            // Pour 23h, on ne génère que 23:00 (pas 23:30)
            const minutesArray = hour === 23 ? ['00'] : ['00', '30'];
            
            for (let minutes of minutesArray) {
                const time = `${hour.toString().padStart(2, '0')}:${minutes}`;
                
                // Vérifier si le créneau est configuré
                const configuredSlot = configuredSlots[time];
                const isOpen = configuredSlot ? configuredSlot.isOpen : true;
                
                // Pour les clients, ne retourner que les créneaux ouverts
                if (isOpen) {
                    const reservationsForTime = reservationsByTime[time] || { confirmed: 0, pending: 0 };
                    const totalReserved = reservationsForTime.confirmed + reservationsForTime.pending;
                    const availableTables = Math.max(0, restaurant.nombreDeTables - totalReserved);
                    
                    availableSlots[time] = {
                        confirmed: reservationsForTime.confirmed,
                        pending: reservationsForTime.pending,
                        availableTables: availableTables,
                        totalTables: restaurant.nombreDeTables,
                        isFull: totalReserved >= restaurant.nombreDeTables
                    };
                }
            }
        }

        res.json(availableSlots);
    } catch (err) {
        console.error('Error fetching available slots:', err);
        res.status(500).json({ message: err.message });
    }
});

// Route publique pour récupérer tous les restaurants
router.get('/public', async (req, res) => {
    try {
        const restaurants = await Restaurant.find({})
            .select('nom cuisine adresse image rating nombreAvis')
            .limit(12);
        res.json(restaurants);
    } catch (error) {
        console.error('Error fetching public restaurants:', error);
        res.status(500).json({ message: 'Erreur lors de la récupération des restaurants' });
    }
});

// Route de test pour ajouter des éléments de menu (à supprimer en production)
router.post('/:id/menu/test', auth, async (req, res) => {
    try {
        const restaurant = await Restaurant.findById(req.params.id);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }

        // Vérifier que l'utilisateur est le propriétaire du restaurant
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Non autorisé à modifier ce menu' });
        }

        const testMenuItems = [
            {
                name: 'Salade César',
                description: 'Laitue romaine, croûtons, parmesan, sauce césar maison',
                price: 12.50,
                category: 'entrée',
                restaurant: req.params.id
            },
            {
                name: 'Steak Frites',
                description: 'Steak de bœuf grillé, frites maison, sauce au poivre',
                price: 24.90,
                category: 'plat',
                restaurant: req.params.id
            },
            {
                name: 'Tiramisu',
                description: 'Biscuits, café, mascarpone, cacao',
                price: 8.50,
                category: 'dessert',
                restaurant: req.params.id
            },
            {
                name: 'Vin Rouge',
                description: 'Bordeaux Saint-Émilion',
                price: 6.50,
                category: 'boisson',
                restaurant: req.params.id
            }
        ];

        const menuItems = await MenuItem.insertMany(testMenuItems);
        res.status(201).json(menuItems);
    } catch (error) {
        console.error('Error adding test menu items:', error);
        res.status(500).json({ message: 'Erreur lors de l\'ajout des éléments de test au menu' });
    }
});

// Endpoint pour les analytics/revenus
router.get('/owner/:id/analytics', auth, async (req, res) => {
    try {
        const userId = req.params.id;
        
        // Vérifier que l'utilisateur demande ses propres données
        if (req.user._id.toString() !== userId) {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }

        // Récupérer tous les restaurants de l'utilisateur
        const restaurants = await Restaurant.find({ owner: userId });
        const restaurantIds = restaurants.map(r => r._id);

        if (restaurantIds.length === 0) {
            return res.json({
                monthlyRevenue: [],
                revenueByType: { online: 0, inPlace: 0, reservations: 0 },
                totalRevenue: 0,
                orderStats: { total: 0, online: 0, inPlace: 0 },
                reservationStats: { total: 0, confirmed: 0 }
            });
        }

        // Calculer les dates pour les 12 derniers mois
        const now = new Date();
        const monthlyData = [];
        
        for (let i = 11; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const nextMonth = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
            
            // Revenus des commandes en ligne (livraison)
            const deliveryOrders = await DeliveryOrder.find({
                restaurant: { $in: restaurantIds },
                paymentStatus: 'paid',
                createdAt: { $gte: date, $lt: nextMonth }
            });
            
            // Revenus des commandes sur place (réservations avec commandes)
            const inPlaceOrders = await Order.find({
                createdAt: { $gte: date, $lt: nextMonth },
                paymentStatus: 'paid'
            }).populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant',
                    match: { _id: { $in: restaurantIds } }
                }
            });
            
            // Filtrer les commandes qui appartiennent aux restaurants de l'utilisateur
            const validInPlaceOrders = inPlaceOrders.filter(order => 
                order.reservation && order.reservation.restaurant
            );
            
            // Revenus estimés des réservations (sans commande)
            const reservations = await Reservation.find({
                restaurant: { $in: restaurantIds },
                status: 'confirmed',
                createdAt: { $gte: date, $lt: nextMonth }
            });
            
            // Calculer les revenus
            const onlineRevenue = deliveryOrders.reduce((sum, order) => sum + order.total, 0);
            const inPlaceRevenue = validInPlaceOrders.reduce((sum, order) => sum + order.total, 0);
            // Estimation: 25€ par personne pour les réservations sans commande
            const reservationRevenue = reservations.reduce((sum, res) => sum + (res.numberOfGuests * 25), 0);
            
            monthlyData.push({
                month: date.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }),
                online: onlineRevenue,
                inPlace: inPlaceRevenue,
                reservations: reservationRevenue,
                total: onlineRevenue + inPlaceRevenue + reservationRevenue
            });
        }

        // Calculer les totaux pour les 12 derniers mois
        const totalOnline = monthlyData.reduce((sum, month) => sum + month.online, 0);
        const totalInPlace = monthlyData.reduce((sum, month) => sum + month.inPlace, 0);
        const totalReservationRevenue = monthlyData.reduce((sum, month) => sum + month.reservations, 0);

        // Statistiques des commandes
        const totalDeliveryOrders = await DeliveryOrder.countDocuments({
            restaurant: { $in: restaurantIds }
        });
        
        const totalInPlaceOrdersCount = await Order.countDocuments({}).then(async (count) => {
            const orders = await Order.find({}).populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant',
                    match: { _id: { $in: restaurantIds } }
                }
            });
            return orders.filter(order => order.reservation && order.reservation.restaurant).length;
        });

        // Statistiques des réservations
        const totalReservationsCount = await Reservation.countDocuments({
            restaurant: { $in: restaurantIds }
        });
        
        const confirmedReservations = await Reservation.countDocuments({
            restaurant: { $in: restaurantIds },
            status: 'confirmed'
        });

        res.json({
            monthlyRevenue: monthlyData,
            revenueByType: {
                online: totalOnline,
                inPlace: totalInPlace,
                reservations: totalReservationRevenue
            },
            totalRevenue: totalOnline + totalInPlace + totalReservationRevenue,
            orderStats: {
                total: totalDeliveryOrders + totalInPlaceOrdersCount,
                online: totalDeliveryOrders,
                inPlace: totalInPlaceOrdersCount
            },
            reservationStats: {
                total: totalReservationsCount,
                confirmed: confirmedReservations
            }
        });

    } catch (err) {
        console.error('Error getting analytics:', err);
        res.status(500).json({ message: err.message });
    }
});

// Endpoint pour les analytics d'un restaurant spécifique
router.get('/:id/analytics', auth, async (req, res) => {
    try {
        const restaurantId = req.params.id;
        
        // Vérifier que le restaurant existe et appartient à l'utilisateur
        const restaurant = await Restaurant.findById(restaurantId);
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }
        
        if (restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }

        // Calculer les dates pour les 12 derniers mois
        const now = new Date();
        const monthlyData = [];
        
        for (let i = 11; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const nextMonth = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
            
            // Revenus des commandes en ligne (livraison)
            const deliveryOrders = await DeliveryOrder.find({
                restaurant: restaurantId,
                paymentStatus: 'paid',
                createdAt: { $gte: date, $lt: nextMonth }
            });
            
            // Revenus des commandes sur place (réservations avec commandes)
            const inPlaceOrders = await Order.find({
                createdAt: { $gte: date, $lt: nextMonth },
                paymentStatus: 'paid'
            }).populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant',
                    match: { _id: restaurantId }
                }
            });
            
            // Filtrer les commandes qui appartiennent au restaurant
            const validInPlaceOrders = inPlaceOrders.filter(order => 
                order.reservation && order.reservation.restaurant
            );
            
            // Revenus estimés des réservations (sans commande)
            const reservations = await Reservation.find({
                restaurant: restaurantId,
                status: 'confirmed',
                createdAt: { $gte: date, $lt: nextMonth }
            });
            
            // Calculer les revenus
            const onlineRevenue = deliveryOrders.reduce((sum, order) => sum + order.total, 0);
            const inPlaceRevenue = validInPlaceOrders.reduce((sum, order) => sum + order.total, 0);
            // Estimation: 25€ par personne pour les réservations sans commande
            const reservationRevenue = reservations.reduce((sum, res) => sum + (res.numberOfGuests * 25), 0);
            
            monthlyData.push({
                month: date.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }),
                online: onlineRevenue,
                inPlace: inPlaceRevenue,
                reservations: reservationRevenue,
                total: onlineRevenue + inPlaceRevenue + reservationRevenue
            });
        }

        // Calculer les totaux pour les 12 derniers mois
        const totalOnline = monthlyData.reduce((sum, month) => sum + month.online, 0);
        const totalInPlace = monthlyData.reduce((sum, month) => sum + month.inPlace, 0);
        const totalReservationRevenue = monthlyData.reduce((sum, month) => sum + month.reservations, 0);

        // Statistiques des commandes
        const totalDeliveryOrders = await DeliveryOrder.countDocuments({
            restaurant: restaurantId
        });
        
        const totalInPlaceOrdersCount = await Order.countDocuments({}).then(async (count) => {
            const orders = await Order.find({}).populate({
                path: 'reservation',
                populate: {
                    path: 'restaurant',
                    match: { _id: restaurantId }
                }
            });
            return orders.filter(order => order.reservation && order.reservation.restaurant).length;
        });

        // Statistiques des réservations
        const totalReservationsCount = await Reservation.countDocuments({
            restaurant: restaurantId
        });
        
        const confirmedReservations = await Reservation.countDocuments({
            restaurant: restaurantId,
            status: 'confirmed'
        });

        res.json({
            monthlyRevenue: monthlyData,
            revenueByType: {
                online: totalOnline,
                inPlace: totalInPlace,
                reservations: totalReservationRevenue
            },
            totalRevenue: totalOnline + totalInPlace + totalReservationRevenue,
            orderStats: {
                total: totalDeliveryOrders + totalInPlaceOrdersCount,
                online: totalDeliveryOrders,
                inPlace: totalInPlaceOrdersCount
            },
            reservationStats: {
                total: totalReservationsCount,
                confirmed: confirmedReservations
            },
            restaurant: {
                id: restaurant._id,
                name: restaurant.name
            }
        });

    } catch (err) {
        console.error('Error getting restaurant analytics:', err);
        res.status(500).json({ message: err.message });
    }
});

module.exports = router; 