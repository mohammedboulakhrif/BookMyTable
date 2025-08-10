const express = require('express');
const router = express.Router();
const LeaveRequest = require('../models/LeaveRequest');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const auth = require('../middleware/auth');

// Créer une demande de congé (employé)
router.post('/', auth, async (req, res) => {
    try {
        const { startDate, endDate, type, reason } = req.body;
        
        if (req.user.role !== 'employee') {
            return res.status(403).json({ message: 'Seuls les employés peuvent faire des demandes de congé' });
        }
        
        // Vérifier que les dates sont valides
        const start = new Date(startDate);
        const end = new Date(endDate);
        
        if (start >= end) {
            return res.status(400).json({ message: 'La date de fin doit être après la date de début' });
        }
        
        if (start < new Date()) {
            return res.status(400).json({ message: 'La date de début ne peut pas être dans le passé' });
        }
        
        const leaveRequest = new LeaveRequest({
            employee: req.user._id,
            restaurant: req.user.restaurant,
            startDate: start,
            endDate: end,
            type,
            reason
        });
        
        await leaveRequest.save();
        await leaveRequest.populate('employee', 'name email position');
        await leaveRequest.populate('restaurant', 'name');
        
        res.status(201).json(leaveRequest);
        
    } catch (err) {
        console.error('Error creating leave request:', err);
        res.status(500).json({ message: err.message });
    }
});

// Récupérer les demandes de congé
router.get('/', auth, async (req, res) => {
    try {
        let query = {};
        
        if (req.user.role === 'restaurateur') {
            // Restaurateur peut voir toutes les demandes de ses employés
            const restaurants = await Restaurant.find({ owner: req.user._id }).select('_id');
            const restaurantIds = restaurants.map(r => r._id);
            query.restaurant = { $in: restaurantIds };
            
        } else if (req.user.role === 'employee') {
            // Employé ne peut voir que ses propres demandes
            query.employee = req.user._id;
        } else {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const { status } = req.query;
        if (status) {
            query.status = status;
        }
        
        const leaveRequests = await LeaveRequest.find(query)
            .populate('employee', 'name email position')
            .populate('restaurant', 'name')
            .populate('reviewedBy', 'name')
            .sort({ createdAt: -1 });
        
        res.json(leaveRequests);
        
    } catch (err) {
        console.error('Error getting leave requests:', err);
        res.status(500).json({ message: err.message });
    }
});

// Approuver/Rejeter une demande de congé (restaurateur)
router.put('/:id/review', auth, async (req, res) => {
    try {
        const { status, reviewNotes } = req.body;
        
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Seuls les restaurateurs peuvent examiner les demandes' });
        }
        
        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ message: 'Statut invalide' });
        }
        
        const leaveRequest = await LeaveRequest.findById(req.params.id);
        if (!leaveRequest) {
            return res.status(404).json({ message: 'Demande de congé non trouvée' });
        }
        
        // Vérifier que la demande appartient à un restaurant du restaurateur
        const restaurant = await Restaurant.findOne({
            _id: leaveRequest.restaurant,
            owner: req.user._id
        });
        if (!restaurant) {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        if (leaveRequest.status !== 'pending') {
            return res.status(400).json({ message: 'Cette demande a déjà été examinée' });
        }
        
        leaveRequest.status = status;
        leaveRequest.reviewedBy = req.user._id;
        leaveRequest.reviewedAt = new Date();
        if (reviewNotes) {
            leaveRequest.reviewNotes = reviewNotes;
        }
        
        await leaveRequest.save();
        await leaveRequest.populate('employee', 'name email position');
        await leaveRequest.populate('restaurant', 'name');
        await leaveRequest.populate('reviewedBy', 'name');
        
        res.json(leaveRequest);
        
    } catch (err) {
        console.error('Error reviewing leave request:', err);
        res.status(500).json({ message: err.message });
    }
});

// Mettre à jour une demande de congé (employé, seulement si pending)
router.put('/:id', auth, async (req, res) => {
    try {
        const { startDate, endDate, type, reason } = req.body;
        
        if (req.user.role !== 'employee') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const leaveRequest = await LeaveRequest.findOne({
            _id: req.params.id,
            employee: req.user._id
        });
        
        if (!leaveRequest) {
            return res.status(404).json({ message: 'Demande de congé non trouvée' });
        }
        
        if (leaveRequest.status !== 'pending') {
            return res.status(400).json({ message: 'Impossible de modifier une demande déjà examinée' });
        }
        
        // Vérifier les dates si modifiées
        if (startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            
            if (start >= end) {
                return res.status(400).json({ message: 'La date de fin doit être après la date de début' });
            }
            
            if (start < new Date()) {
                return res.status(400).json({ message: 'La date de début ne peut pas être dans le passé' });
            }
            
            leaveRequest.startDate = start;
            leaveRequest.endDate = end;
        }
        
        if (type) leaveRequest.type = type;
        if (reason) leaveRequest.reason = reason;
        
        await leaveRequest.save();
        await leaveRequest.populate('employee', 'name email position');
        await leaveRequest.populate('restaurant', 'name');
        
        res.json(leaveRequest);
        
    } catch (err) {
        console.error('Error updating leave request:', err);
        res.status(500).json({ message: err.message });
    }
});

// Supprimer une demande de congé (employé ou restaurateur)
router.delete('/:id', auth, async (req, res) => {
    try {
        const leaveRequest = await LeaveRequest.findById(req.params.id);
        
        if (!leaveRequest) {
            return res.status(404).json({ message: 'Demande de congé non trouvée' });
        }
        
        if (req.user.role === 'employee') {
            // Employé ne peut supprimer que ses propres demandes en attente
            if (leaveRequest.employee.toString() !== req.user._id.toString()) {
                return res.status(403).json({ message: 'Accès non autorisé' });
            }
            
            if (leaveRequest.status !== 'pending') {
                return res.status(400).json({ message: 'Impossible de supprimer une demande déjà examinée' });
            }
            
        } else if (req.user.role === 'restaurateur') {
            // Restaurateur peut supprimer les demandes de ses employés
            const restaurant = await Restaurant.findOne({
                _id: leaveRequest.restaurant,
                owner: req.user._id
            });
            
            if (!restaurant) {
                return res.status(403).json({ message: 'Accès non autorisé' });
            }
            
        } else {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        await LeaveRequest.findByIdAndDelete(req.params.id);
        res.json({ message: 'Demande de congé supprimée avec succès' });
        
    } catch (err) {
        console.error('Error deleting leave request:', err);
        res.status(500).json({ message: err.message });
    }
});

module.exports = router; 