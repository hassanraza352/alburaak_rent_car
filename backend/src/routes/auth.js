import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Admin from '../models/Admin.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.post('/login', async (req,res,next)=>{ try {
  const {username,password}=req.body;
  const admin=await Admin.findOne({username:String(username||'').trim(),isActive:true});
  if(!admin || !(await bcrypt.compare(String(password||''),admin.passwordHash))) return res.status(401).json({message:'Invalid username or password'});
  const token=jwt.sign({id:admin._id,username:admin.username,role:admin.role},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'1d'});
  res.json({token,admin:{username:admin.username,role:admin.role}});
 } catch(e){next(e);} });


router.post('/change-password', requireAuth, async (req, res, next) => {
    try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    // Validate input
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        message: 'All password fields are required'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        message: 'New passwords do not match'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        message: 'Password must be at least 8 characters'
      });
    }

    // Get admin ID from authenticated JWT
    const admin = await Admin.findById(req.admin.id);

    if (!admin || !admin.isActive) {
      return res.status(404).json({
        message: 'Admin not found'
      });
    }

    // Verify current password
    const isMatch = await bcrypt.compare(
      currentPassword,
      admin.passwordHash
    );

    if (!isMatch) {
      return res.status(401).json({
        message: 'Current password is incorrect'
      });
    }

    // Hash and update new password
    admin.passwordHash = await bcrypt.hash(newPassword, 12);
    await admin.save();

    res.json({
      message: 'Password updated successfully'
    });

  } catch (error) {
    next(error);
  }
});

export default router;
