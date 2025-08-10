const express = require('express');
const router = express.Router();
const Shift = require('../models/Shift');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const auth = require('../middleware/auth');

// Créer un shift (restaurateur)
router.post('/', auth, async (req, res) => {
    try {
        const { employeeId, restaurantId, date, startTime, endTime, position, notes } = req.body;
        
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        // Vérifier que l'employé appartient au restaurateur
        const employee = await User.findOne({
            _id: employeeId,
            employer: req.user._id,
            role: 'employee'
        });
        
        if (!employee) {
            return res.status(404).json({ message: 'Employé non trouvé' });
        }
        
        // Vérifier que le restaurant appartient au restaurateur
        const restaurant = await Restaurant.findOne({
            _id: restaurantId,
            owner: req.user._id
        });
        
        if (!restaurant) {
            return res.status(404).json({ message: 'Restaurant non trouvé' });
        }
        
        const shift = new Shift({
            employee: employeeId,
            restaurant: restaurantId,
            date: new Date(date),
            startTime,
            endTime,
            position,
            notes,
            createdBy: req.user._id
        });
        
        await shift.save();
        await shift.populate('employee', 'name email position');
        await shift.populate('restaurant', 'name');
        
        res.status(201).json(shift);
        
    } catch (err) {
        console.error('Error creating shift:', err);
        res.status(500).json({ message: err.message });
    }
});

// Récupérer les shifts (restaurateur ou employé)
router.get('/', auth, async (req, res) => {
    try {
        const { startDate, endDate, employeeId, restaurantId } = req.query;
        let query = {};
        
        if (req.user.role === 'restaurateur') {
            // Restaurateur peut voir tous les shifts de ses restaurants
            const restaurants = await Restaurant.find({ owner: req.user._id }).select('_id');
            const restaurantIds = restaurants.map(r => r._id);
            query.restaurant = { $in: restaurantIds };
            
            if (employeeId) {
                // Vérifier que l'employé appartient au restaurateur
                const employee = await User.findOne({
                    _id: employeeId,
                    employer: req.user._id,
                    role: 'employee'
                });
                if (!employee) {
                    return res.status(404).json({ message: 'Employé non trouvé' });
                }
                query.employee = employeeId;
            }
            
            if (restaurantId) {
                query.restaurant = restaurantId;
            }
            
        } else if (req.user.role === 'employee') {
            // Employé ne peut voir que ses propres shifts
            query.employee = req.user._id;
        } else {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        // Filtrer par dates si spécifiées
        if (startDate && endDate) {
            query.date = {
                $gte: new Date(startDate),
                $lte: new Date(endDate)
            };
        }
        
        const shifts = await Shift.find(query)
            .populate('employee', 'name email position')
            .populate('restaurant', 'name')
            .sort({ date: 1, startTime: 1 });
        
        res.json(shifts);
        
    } catch (err) {
        console.error('Error getting shifts:', err);
        res.status(500).json({ message: err.message });
    }
});

// Mettre à jour un shift
router.put('/:id', auth, async (req, res) => {
    try {
        const { date, startTime, endTime, position, notes, status } = req.body;
        
        const shift = await Shift.findById(req.params.id);
        if (!shift) {
            return res.status(404).json({ message: 'Shift non trouvé' });
        }
        
        if (req.user.role === 'restaurateur') {
            // Vérifier que le shift appartient à un restaurant du restaurateur
            const restaurant = await Restaurant.findOne({
                _id: shift.restaurant,
                owner: req.user._id
            });
            if (!restaurant) {
                return res.status(403).json({ message: 'Accès non autorisé' });
            }
            
            // Restaurateur peut modifier tous les champs
            if (date) shift.date = new Date(date);
            if (startTime) shift.startTime = startTime;
            if (endTime) shift.endTime = endTime;
            if (position) shift.position = position;
            if (notes) shift.notes = notes;
            if (status) shift.status = status;
            
        } else if (req.user.role === 'employee') {
            // Vérifier que le shift appartient à l'employé
            if (shift.employee.toString() !== req.user._id.toString()) {
                return res.status(403).json({ message: 'Accès non autorisé' });
            }
            
            // Employé peut seulement confirmer le shift
            if (status === 'confirmed') {
                shift.status = status;
            } else {
                return res.status(403).json({ message: 'Action non autorisée' });
            }
        } else {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        await shift.save();
        await shift.populate('employee', 'name email position');
        await shift.populate('restaurant', 'name');
        
        res.json(shift);
        
    } catch (err) {
        console.error('Error updating shift:', err);
        res.status(500).json({ message: err.message });
    }
});

// Supprimer un shift
router.delete('/:id', auth, async (req, res) => {
    try {
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const shift = await Shift.findById(req.params.id);
        if (!shift) {
            return res.status(404).json({ message: 'Shift non trouvé' });
        }
        
        // Vérifier que le shift appartient à un restaurant du restaurateur
        const restaurant = await Restaurant.findOne({
            _id: shift.restaurant,
            owner: req.user._id
        });
        if (!restaurant) {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        await Shift.findByIdAndDelete(req.params.id);
        res.json({ message: 'Shift supprimé avec succès' });
        
    } catch (err) {
        console.error('Error deleting shift:', err);
        res.status(500).json({ message: err.message });
    }
});

module.exports = router; 